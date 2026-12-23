// Slow networks, restarts, new releases and lost storage. The app must recover without a restart.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {sender,recipient} from '../src/lib/model.ts'
import {access,button,eventually,launch,line,origin,signIn,state} from './web-client.mjs'

const engine=process.env.ENGINE||'chromium'
const browser=await launch(engine)
// WebKit hides requests from page.route as soon as a service worker controls the page. The worker has its own check below.
const page=await signIn(browser,sender,390,844,{serviceWorkers:'block'})
const dialog=page.locator('dialog[open]')
const click=name=>button(page,name).click()
const send=button(page,'Senden')
const change=async patch=>page.route('**/api/state',async route=>{
 const response=await route.fetch(),json=await response.json()
 // A reload can cancel the request in between.
 await route.fulfill({response,json:patch(json)??json}).catch(()=>{})
})
const publish=(who,title)=>who.evaluate(async title=>{
 const body=JSON.stringify({kind:'post',phase:4,due:0,source:'m9',title,request:crypto.randomUUID()})
 return (await fetch('/api/publish',{method:'POST',headers:{'Content-Type':'application/json'},body})).status
},title)
// Another release with a widget that this page does not know.
const release=s=>{s.build='next-release';s.settings.layout='both';s.settings.birthday=true;s.settings.order.push('birthday')}
try{
 await page.locator('.paper').waitFor()
 const answer=await page.request.get(origin+'/api/state')
 assert.equal(answer.headers()['content-encoding'],'gzip')
 assert.equal((await answer.json()).build,await page.evaluate(()=>document.documentElement.dataset.build))
 const frame=await page.request.get(origin+'/api/device',{headers:{Authorization:'Bearer '+access[sender].device,'X-Power':'usb','Accept-Encoding':'gzip'}})
 assert.equal(frame.headers()['cache-control'],'private, no-store, no-transform')
 assert.equal((await frame.body()).length,192000)
 assert.ok(!frame.headers()['content-encoding'])

 // A drawing in progress stays open. Every other page reloads on its own, exactly once.
 await click('Blau')
 await line(page,[[80,60],[200,160],[320,90]])
 await eventually(()=>send.isEnabled())
 await page.evaluate(()=>window.sameDocument=true)
 await change(release)
 await page.evaluate(()=>window.dispatchEvent(new Event('online')))
 await page.getByText('Neue Version bereit').waitFor()
 assert.ok(await page.evaluate(()=>window.sameDocument)&&await send.isEnabled())
 await page.unroute('**/api/state')
 await Promise.all([page.waitForEvent('load'),click('Neu laden')])
 await eventually(()=>send.isEnabled())
 assert.equal(await page.getByText('Neue Version bereit').count(),0)
 await click('Display')
 await page.evaluate(()=>{sessionStorage.clear();window.sameDocument=true})
 let loads=0
 page.on('load',()=>loads++)
 await change(release)
 await Promise.all([page.waitForEvent('load'),page.evaluate(()=>window.dispatchEvent(new Event('online')))])
 await page.unroute('**/api/state')
 await page.locator('.app').waitFor()
 await delay(4000)
 assert.equal(loads,1)
 assert.ok(await send.isEnabled(),'Der Entwurf bleibt nach dem Neuladen erhalten')
 console.log(engine,'· Neue Version: Zeichnung bleibt offen, andere Seiten laden einmal neu OK')

 // The connection to IndexedDB can disappear while the app is in the background.
 await page.addInitScript(()=>{
  const open=IDBFactory.prototype.open
  let failures=Number(sessionStorage.getItem('failures')||0)
  IDBFactory.prototype.open=function(...args){
   if(failures-->0)throw new DOMException('Connection to Indexed Database server lost','UnknownError')
   const request=open.apply(this,args)
   request.addEventListener('success',()=>window.connection=request.result)
   return request
  }
 })
 await page.evaluate(()=>sessionStorage.setItem('failures','1'))
 await page.reload()
 await eventually(()=>send.isEnabled())
 await page.evaluate(()=>{sessionStorage.removeItem('failures');window.connection.close()})
 const strokes=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const request=window.connection.transaction('drafts').objectStore('drafts').getAll()
  request.onsuccess=()=>resolve(Math.max(0,...request.result.map(d=>d.sheet.lines.length)))
  request.onerror=()=>reject(request.error)
 }).catch(()=>0))
 await line(page,[[80,260],[200,360],[320,290]])
 await eventually(async()=>await strokes()===2)
 assert.equal(await page.getByText('Lokales Sichern fehlgeschlagen').count(),0)
 await page.reload()
 await eventually(()=>send.isEnabled())
 console.log(engine,'· Entwurf nach fehlgeschlagener und verlorener Datenbankverbindung OK')

 // Answers slower than the polling interval still have to arrive.
 const partner=await signIn(browser,recipient)
 await click('Post')
 await page.route('**/api/state',async route=>{
  const response=await route.fetch()
  await delay(6000)
  await route.fulfill({response}).catch(()=>{})
 })
 await delay(5500)
 const slow='Langsames Netz '+engine
 assert.equal(await publish(partner,slow),200)
 await page.getByText(slow,{exact:true}).waitFor({timeout:20000})
 await page.unrouteAll({behavior:'ignoreErrors'})
 console.log(engine,'· Neue Post bei sechs Sekunden Antwortzeit OK')

 // Long archives open in steps.
 const id=i=>'x'.repeat(11)+String(i).padStart(4,'0')
 await page.route('**/api/image/xxxx*',route=>route.fulfill({status:404,json:{error:'Test'}}))
 await change(s=>{
  const post=s.entries.find(e=>e.title===slow)
  s.entries=Array.from({length:130},(_,i)=>({...post,id:id(i),title:'Karte '+i,due:post.due-i*60000}))
 })
 await page.evaluate(()=>window.dispatchEvent(new Event('online')))
 const tiles=page.locator('.tile')
 await eventually(async()=>await tiles.count()===60)
 await click('Mehr anzeigen')
 assert.equal(await tiles.count(),120)
 await click('Mehr anzeigen')
 assert.equal(await tiles.count(),130)
 assert.equal(await button(page,'Mehr anzeigen').count(),0)
 await click('Gesendet');await click('Erhalten')
 assert.equal(await tiles.count(),60)
 await page.unrouteAll({behavior:'ignoreErrors'})
 console.log(engine,'· Langes Postfach in Schritten OK')

 // Unsaved settings survive every tab, unless the person discards them.
 const saved=(await state(page)).settings
 await click('Widgets')
 const layout=saved.layout==='full'?'Mit Widgets':'Vollbild'
 const pressed=()=>button(page,layout).getAttribute('aria-pressed')
 await click(layout)
 await click('Display');assert.equal(await dialog.count(),0)
 await click('Post');await button(dialog,'Weiter bearbeiten').click()
 await click('Widgets');assert.equal(await pressed(),'true')
 await click('Zeichnen');await button(dialog,'Schliessen').click()
 assert.equal(await pressed(),'true')
 await click('Sticker');await button(dialog,'Verwerfen').click()
 await page.getByRole('heading',{name:'Unsere Sticker'}).waitFor()
 await click('Widgets');assert.equal(await pressed(),'false')
 await click('Post');assert.equal(await dialog.count(),0)
 assert.deepEqual((await state(page)).settings,saved)
 console.log(engine,'· Warnung vor ungespeicherten Widgets OK')

 // A restart of the server is no reason to sign in again.
 await page.route('**/api/state',route=>route.fulfill({status:503,json:{error:'Kurz nicht erreichbar.'}}))
 await page.reload()
 await page.getByText('Kurz nicht erreichbar.').waitFor()
 await button(page,'Erneut versuchen').waitFor()
 assert.equal(await page.getByLabel('Passwort',{exact:true}).count(),0)
 await page.unroute('**/api/state')
 await page.locator('.app').waitFor({timeout:9000})
 await page.context().clearCookies()
 await page.reload()
 await page.getByLabel('Passwort',{exact:true}).waitFor()
 console.log(engine,'· Störung beim Öffnen ohne erneute Anmeldung OK')
 assert.deepEqual(page.errors,[]);assert.deepEqual(partner.errors,[])

 // Playwright does not see requests of a service worker. Use the real worker behind a failing server.
 const type={js:'text/javascript',html:'text/html',png:'image/png',webp:'image/webp'}
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  if(path==='/')return res.writeHead(502,{'Content-Type':'text/html'}).end('<h1>502 Bad gateway</h1>')
  if(path==='/start')return res.writeHead(200,{'Content-Type':'text/html'}).end('<h1>Start</h1>')
  try{const file=readFileSync('public'+path);res.writeHead(200,{'Content-Type':type[path.split('.').pop()]}).end(file)}
  catch{res.writeHead(404).end()}
 }).listen(0,'127.0.0.1')
 await once(server,'listening')
 try{
  const visitor=await browser.newPage(),site='http://127.0.0.1:'+server.address().port
  await visitor.goto(site+'/start')
  await visitor.evaluate(async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready})
  await visitor.goto(site+'/')
  await visitor.getByRole('heading',{name:'Gerade offline.'}).waitFor()
 }finally{server.closeAllConnections();server.close()}
 console.log(engine,'· Eigene Seite statt 502 OK')
}catch(e){
 console.error(engine,page.errors)
 await page.screenshot({path:'.build/'+engine+'-resilience-failed.png'}).catch(()=>{})
 throw e
}finally{await browser.close()}
