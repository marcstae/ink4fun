import {sender,recipient,nameOf,stickerCatalog} from '../src/lib/model.ts'
import assert from 'node:assert/strict'
import {button,launch,signIn,state,snap,line,eventually,origin,access} from './web-client.mjs'

const sendFirst='An '+nameOf(sender)+' senden',sendReply='An '+nameOf(recipient)+' senden'
const physical=process.env.USB_TEST==='1'
async function entryNonce(){
 const res=await fetch(origin)
 assert.equal(res.status,200)
 assert.match(res.headers.get('cache-control'),/no-store/)
 const csp=res.headers.get('content-security-policy')
 const scripts=csp.split(';').map(s=>s.trim()).find(s=>s.startsWith('script-src '))
 assert.doesNotMatch(scripts,/unsafe-inline|unsafe-eval/)
 const nonce=scripts.match(/'nonce-([\w+/=]+)'/)?.[1]
 assert.ok(nonce&&nonce.length>=22)
 const tags=[...(await res.text()).matchAll(/<script\b[^>]*>/g)]
 assert.ok(tags.length)
 for(const [tag] of tags)assert.ok(tag.includes('nonce="'+nonce+'"'),'Unmarked boot script')
 return nonce
}
assert.notEqual(await entryNonce(),await entryNonce())
// The unused image optimizer of Next.js must not resize pictures for strangers.
assert.equal((await fetch(origin+'/_next/image?url=%2Fotter.webp&w=640&q=75')).status,404)
const safari=await launch('webkit')
const chrome=await launch()
const a=await signIn(safari,recipient)
const m=await signIn(chrome,sender,1280,850)
const ack=async who=>{
 const headers={Authorization:'Bearer '+access[who].device}
 const frame=await a.request.get(origin+'/api/device',{headers})
 assert.equal(frame.status(),200)
 const h=frame.headers()
 const r=await a.request.post(origin+'/api/device',{headers,data:{id:h['x-card'],proof:h['x-proof'],hash:h['x-hash']}})
 assert.equal(r.status(),200)
}
try{
 assert.equal((await state(a)).phase,0)
 if(!physical){await ack(recipient);await ack(sender)}
 assert.equal(await a.locator('.eyebrow').innerText(),'Töörlii Nummer 24 ❤️')
 await button(a,'Hilfe').click()
 await snap(a,'gift-help')
 const info=await a.locator('dialog').innerText()
 assert.ok(info.includes(sendFirst))
 assert.doesNotMatch(info,/Home-Bildschirm|nächste Mal/)
 await button(a,'Fertig').click()
 await snap(a,'gift-01')
 // An installed copy must keep using its original drafts after the rename.
 await a.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('eink2love',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('drafts')
  request.onsuccess=()=>{request.result.close();resolve()}
  request.onerror=()=>reject(request.error)
 }))
 await button(a,'Herz zeichnen').click()
 await a.locator('.paper').waitFor()
 await a.locator('.paper-loading').waitFor({state:'hidden'})
 await eventually(async()=>await a.locator('.paper').evaluate(p=>p.clientWidth>1000))
 await snap(a,'gift-02')
 assert.ok(await button(a,sendFirst).isDisabled())
 assert.equal(await button(a,'Herzhilfe').getAttribute('aria-pressed'),'true')
 await button(a,'Herzhilfe').click()
 assert.ok(await button(a,sendFirst).isDisabled())
 await line(a,[[398,85],[417,107]])
 await eventually(()=>button(a,sendFirst).isEnabled())
 await button(a,'Rückgängig').click()
 assert.ok(await button(a,sendFirst).isDisabled())
 await snap(a,'gift-hint')
 const heart=[]
 for(let i=0;i<=120;i++){
  const u=2*Math.PI*i/120
  const x=400+4.6*16*Math.sin(u)**3
  const y=91-4.65*(13*Math.cos(u)-5*Math.cos(2*u)-2*Math.cos(3*u)-Math.cos(4*u))
  heart.push([x,y])
 }
 await line(a,heart)
 await eventually(()=>button(a,sendFirst).isEnabled())
 await button(a,'Ganzes Bild').click()
 await button(a,'Zum Herz').click()
 await button(a,'Ganzes Bild').click()
 await button(a,'Herzhilfe').click()
 await snap(a,'gift-03')
 await a.reload()
 await a.setViewportSize({width:402,height:640})
 await button(a,'Herz zeichnen').click()
 await eventually(()=>button(a,sendFirst).isEnabled())
 assert.deepEqual(await a.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name)),['eink2love'])
 await button(a,'Ganzes Bild').waitFor()
 await eventually(async()=>await a.locator('.paper').evaluate(el=>el.clientWidth>el.parentElement.clientWidth*1.4))
 await a.setViewportSize({width:390,height:844})
 await eventually(async()=>await a.locator('.paper').evaluate(el=>el.clientWidth>1000))
 await button(a,'Ganzes Bild').click()
 await button(a,'Konto').click()
 await button(a,'Abmelden').click()
 await a.getByLabel('Name',{exact:true}).fill(nameOf(recipient))
 await a.getByLabel('Passwort',{exact:true}).fill(access[recipient].password)
 await button(a,'Anmelden').click()
 await button(a,'Herz zeichnen').click()
 await button(a,'Ganzes Bild').waitFor()
 await eventually(async()=>await a.locator('.paper').evaluate(el=>el.clientWidth>1000))
 await eventually(()=>button(a,sendFirst).isEnabled())
 await snap(a,'gift-reopen')
 await button(a,'Vorschau').click()
 await a.locator('dialog canvas').waitFor({timeout:22000})
 await snap(a,'gift-04')
 await button(a,'Weiterzeichnen').click()
 console.log('WebKit · Herz mit optionaler Hilfe, Undo, Autosave und Vorschau OK')
 if(physical){
  console.log('Warte auf Empfang beider Startbilder und Panelruhe')
  await eventually(async()=>(await state(m)).ready,305000,3000)
 }
 await button(a,sendFirst).click()
 await eventually(async()=>(await state(a)).phase===4)
 await button(a,'Post').waitFor()
 await snap(a,'gift-05')
 await line(a,[[175,245],[220,255]])
 await eventually(()=>button(a,'Senden').isEnabled())
 assert.equal(await a.locator('dialog[open]').count(),0)
 await eventually(async()=>(await state(m)).phase===2)
 await button(m,'Weiterzeichnen').click({timeout:12000})
 await m.locator('.paper').waitFor()
 await m.locator('.paper-loading').waitFor({state:'hidden'})
 assert.ok(await button(m,sendReply).isDisabled())
 await line(m,[[575,68],[586,97],[614,100],[589,117],[594,144],[574,128],[549,145],[555,116],[531,101],[563,97],[575,68]])
 await eventually(()=>button(m,sendReply).isEnabled())
 await snap(m,'gift-06')
 await button(m,sendReply).click()
 await eventually(async()=>(await state(m)).phase===4)
 if(!physical){
  assert.ok((await state(m)).entries.filter(e=>e.kind==='post').every(e=>!e.shown&&!e.onDisplay))
  await ack(recipient)
  await ack(sender)
 }
 await eventually(async()=>(await state(m)).entries.filter(e=>e.kind==='post').every(e=>e.shown>0),160000,1500)
 for(const page of [a,m]){
  await button(page,'Post').waitFor({timeout:15000})
  assert.equal(await page.locator('dialog[open]').count(),0)
 }
 assert.ok(await button(a,'Senden').isEnabled())
 await snap(a,'gift-07')
 await button(a,'Sticker').click()
 await button(a,'Sticker hochladen').waitFor()
 await a.locator('.toast').waitFor({state:'hidden'})
 const stickers=a.locator('.grid img')
 assert.equal(await stickers.count(),stickerCatalog.length)
 await eventually(()=>stickers.evaluateAll(imgs=>imgs.slice(0,4).every(img=>img.naturalWidth>0)))
 await snap(a,'sticker-library')
 await button(a,'Liebe').click()
 await eventually(()=>stickers.evaluateAll(imgs=>imgs.slice(0,4).every(img=>img.naturalWidth>0)))
 await snap(a,'sticker-love')
 if(!physical)for(const page of [a,m]){
  // After viewing private post and stickers, only the public fallback belongs in Cache Storage.
  const cached=await page.evaluate(async()=>{
   const paths=[]
   for(const key of await caches.keys())for(const req of await (await caches.open(key)).keys())paths.push(new URL(req.url).pathname)
   return paths.sort()
  })
  assert.deepEqual(cached,['/icon-192.png','/icon-512.png','/icon-maskable.png','/offline.html','/otter.webp'])
  await page.reload()
  await page.locator('.app').waitFor()
  await page.context().setOffline(true)
  try{
   await page.goto(origin)
   await page.getByRole('heading',{name:'Gerade offline.'}).waitFor()
  }finally{await page.context().setOffline(false)}
  await page.getByText('Erneut versuchen',{exact:true}).click()
  await page.locator('.app').waitFor()
 }
 assert.deepEqual(m.errors,[]);assert.deepEqual(a.errors,[])
 console.log('Beide konnten direkt weiterzeichnen, getrennte Bestätigung beider Displays OK')
}catch(e){
 console.log('WebKit',a.errors,'Chromium',m.errors)
 for(const [who,page] of [[recipient,a],[sender,m]])await page.screenshot({path:'.build/error-'+who+'.png'}).catch(()=>{})
 throw e
}finally{await safari.close();await chrome.close()}
