import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {chromium,webkit} from 'playwright'
export const origin=process.env.LOVE_ORIGIN
assert.match(origin||'',/^http:\/\/127\.0\.0\.1:324[1-9]$/)
assert.match(process.env.LOVE_DIR||'',/^\.build\/test-[a-zA-Z0-9-]+$/)
export const access=JSON.parse(readFileSync(process.env.LOVE_DIR+'/access.json'))
export const button=(page,name)=>page.getByRole('button',{name,exact:true})
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export async function launch(engine='chromium'){
 if(engine==='webkit')return webkit.launch()
 return chromium.launch(existsSync(chrome)?{executablePath:chrome}:{})
}
export async function signIn(browser,user,width=390,height=844,options={}){
 const page=await browser.newPage({viewport:{width,height},hasTouch:true,deviceScaleFactor:1,locale:'de-CH',timezoneId:'America/New_York',...options})
 page.setDefaultTimeout(9500)
 page.errors=[]
 page.on('pageerror',err=>page.errors.push(err.message.slice(0,140)))
 await page.addInitScript(()=>{
  window.addEventListener('securitypolicyviolation',e=>console.error('CSP: '+e.effectiveDirective))
 })
 page.on('console',msg=>{if(msg.text().startsWith('CSP: '))page.errors.push(msg.text())})
 await page.goto(origin)
 await page.getByLabel('Name',{exact:true}).fill(user)
 const password=page.getByLabel('Passwort',{exact:true})
 await password.fill(access[user].password)
 assert.equal(await password.getAttribute('type'),'password')
 await button(page,'Passwort anzeigen').click()
 assert.equal(await password.getAttribute('type'),'text')
 await button(page,'Passwort verbergen').click()
 assert.equal(await password.getAttribute('type'),'password')
 await button(page,'Anmelden').click()
 await page.locator('.app').waitFor()
 return page
}
export async function snap(page,name){
 await page.evaluate(()=>document.fonts.ready)
 await page.screenshot({path:'.build/'+name+'.png',animations:'disabled'})
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
 assert.ok(overflow<=1,name+' läuft horizontal über')
}
export async function state(page){
 const r=await page.request.get(origin+'/api/state',{headers:{'X-Widget-Catalog':'2'}})
 assert.ok(r.ok());return r.json()
}
export async function line(page,points){
 const box=await page.locator('.paper').boundingBox()
 const at=([x,y])=>[box.x+box.width*x/800,box.y+box.height*y/480]
 await page.mouse.move(...at(points[0]))
 await page.mouse.down()
 for(const point of points.slice(1))await page.mouse.move(...at(point))
 await page.mouse.up()
}
export async function eventually(test,ms=10000,interval=250){
 const end=Date.now()+ms
 while(Date.now()<end){
  if(await test())return
  await new Promise(r=>setTimeout(r,interval))
 }
 throw new Error('Zeitlimit für '+test.toString().slice(0,115))
}
