// Slow networks, restarts, new releases and lost storage. The app must recover without a restart.
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {sender,recipient} from '../src/lib/model.ts'
import {assetPath} from '../src/server/render.ts'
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
const online=who=>who.evaluate(()=>window.dispatchEvent(new Event('online')))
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
 // The new page takes longer than the next poll. Meanwhile the old one must not draw the new data.
 await page.route(origin+'/',async route=>{await delay(6000);await route.continue()})
 await Promise.all([page.waitForEvent('load',{timeout:15000}),online(page)])
 assert.deepEqual(page.errors,[])
 await page.unroute(origin+'/');await page.unroute('**/api/state')
 await page.locator('.app').waitFor()
 await delay(4000)
 assert.equal(loads,1)
 assert.ok(await send.isEnabled(),'Der Entwurf bleibt nach dem Neuladen erhalten')
 console.log(engine,'· Neue Version: Zeichnung bleibt offen, andere Seiten laden einmal neu OK')

 // A drawing nobody has touched since opening is stored and may reload.
 const next=async patch=>{await page.unroute('**/api/state');await page.evaluate(()=>sessionStorage.clear());await change(patch)}
 await next(release)
 await Promise.all([page.waitForEvent('load'),online(page)])
 await eventually(()=>send.isEnabled())
 // The clock goes on while a drawing is open, so that planning suggests a time in the future.
 await next(s=>{s.time-=864e5})
 await online(page);await delay(700)
 await line(page,[[400,60],[500,160]])
 await next(s=>{delete s.build})
 await online(page)
 await page.getByText('Neue Version bereit').waitFor()
 await click('Für später planen')
 await button(dialog,'Planen').click()
 await page.getByText('Karte geplant.').waitFor()
 await page.waitForEvent('load',{timeout:20000})
 await page.locator('.paper').waitFor()
 // The next browser uses the same database and plans a card minutes later. The app asks for five minutes in between.
 const {time,entries}=await state(page)
 const {id:planned,version}=entries.filter(e=>e.author===sender&&e.due>time).sort((a,b)=>b.createdAt-a.createdAt)[0]
 assert.equal(await page.evaluate(async body=>(await fetch('/api/delete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).status,{id:planned,version,future:true}),200)
 console.log(engine,'· Neue Version: Uhr läuft weiter, nach dem Versand lädt die App neu OK')

 // A card on its way is never cancelled, even from another tab.
 await line(page,[[80,60],[200,160],[320,90]])
 await eventually(()=>send.isEnabled())
 await page.route('**/api/publish',async route=>{await delay(8000);await route.continue()})
 const posts=(await state(page)).entries.length
 await send.click()
 await eventually(async()=>!await send.isEnabled())
 await click('Post')
 await next(release)
 let uploaded=false
 const answered=page.waitForResponse('**/api/publish',{timeout:20000}).then(r=>uploaded=r.ok())
 await Promise.all([page.waitForEvent('load',{timeout:30000}).then(()=>assert.ok(uploaded,'Die App hat den Versand abgebrochen')),online(page),answered])
 await page.unrouteAll({behavior:'ignoreErrors'})
 assert.equal((await state(page)).entries.length,posts+1)
 await line(page,[[80,60],[200,160],[320,90]])
 await eventually(()=>send.isEnabled())
 console.log(engine,'· Neue Version: laufender Versand wird fertig OK')

 // The connection to IndexedDB can disappear while the app is in the background.
 await page.addInitScript(()=>{
  const open=IDBFactory.prototype.open
  let failures=Number(sessionStorage.getItem('failures')||0),refusals=Number(sessionStorage.getItem('refusals')||0)
  const {databases}=IDBFactory.prototype
  IDBFactory.prototype.databases=function(){return refusals-->0?Promise.reject(new DOMException('Connection to Indexed Database server lost','UnknownError')):databases.call(this)}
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

 // If the drawing cannot be read at the start, the next stroke is added to it and does not replace it.
 for(const [failures,refusals,count] of [[2,0,3],[1,1,4]]){
  await page.evaluate(([failures,refusals])=>{sessionStorage.setItem('failures',failures);sessionStorage.setItem('refusals',refusals)},[failures,refusals])
  await page.reload()
  await page.getByText('Lokales Sichern fehlgeschlagen').waitFor()
  assert.equal(await send.isEnabled(),false)
  await page.evaluate(()=>sessionStorage.clear())
  await line(page,[[400,260],[500,360],[620,290]])
  await eventually(async()=>await strokes()===count)
  assert.equal(await page.getByText('Lokales Sichern fehlgeschlagen').count(),0)
  await click('Rückgängig')
  await eventually(async()=>await strokes()===count-1)
  await click('Wiederholen')
  await eventually(async()=>await strokes()===count)
 }
 assert.deepEqual(await page.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name)),['ink4fun'])
 console.log(engine,'· Entwurf nach fehlgeschlagener und verlorener Datenbankverbindung OK')

 // A late recovery puts the saved photos behind the one just chosen in the picker.
 const photo=page.locator('input[type=file]')
 await photo.setInputFiles(assetPath('m4'))
 await button(page,'Bild anpassen').waitFor()
 await eventually(()=>send.isEnabled())
 await page.evaluate(()=>sessionStorage.setItem('failures','2'))
 await page.reload()
 await page.getByText('Lokales Sichern fehlgeschlagen').waitFor()
 await page.evaluate(()=>sessionStorage.removeItem('failures'))
 await photo.setInputFiles(assetPath('m23'))
 await button(page,'Nächstes Foto').waitFor()
 await eventually(()=>send.isEnabled())
 assert.equal(await button(page,'Nächstes Foto').textContent(),'2/2')
 assert.equal(await strokes(),4)
 console.log(engine,'· Wiederhergestelltes Foto und Striche erhalten, neues Foto ausgewählt OK')

 // Only text on a photo uses Lora 600. If that file arrives last, the restored draft still has to pick it up.
 const letters=await signIn(browser,sender,390,844,{serviceWorkers:'block'}),box=letters.locator('dialog[open]')
 await letters.locator('.paper').waitFor()
 await letters.locator('input[type=file]').setInputFiles(assetPath('m23'))
 await button(letters,'Bild anpassen').waitFor()
 await button(letters,'Text').click()
 await box.getByLabel('Kartentext').fill('Chunsch mit?')
 await button(box,'Buch').click();await button(box,'Fertig').click()
 const lettering=()=>letters.locator('.paper canvas').last().evaluate(canvas=>canvas.toDataURL())
 await eventually(()=>button(letters,'Senden').isEnabled())
 const written=await lettering()
 await letters.route('**/api/state',async route=>{await delay(1000);await route.continue()})
 await letters.route('**/lora-latin-600-normal*',async route=>{await delay(3000);await route.continue()})
 await letters.reload();await button(letters,'Bild anpassen').waitFor()
 assert.notEqual(await lettering(),written)
 await eventually(async()=>await lettering()===written)
 assert.deepEqual(letters.errors,[]);await letters.close()
 console.log(engine,'· Fotoentwurf mit spät geladener Schrift OK')

 // Without local storage a drawing exists only on this page. The banner must not offer to throw it away.
 const memory=await signIn(browser,sender,390,844,{serviceWorkers:'block'})
 await memory.addInitScript(()=>{IDBFactory.prototype.open=()=>{throw new DOMException('No storage','UnknownError')}})
 await memory.reload();await memory.locator('.paper').waitFor()
 await line(memory,[[80,60],[200,160],[320,90]])
 await memory.route('**/api/state',async route=>{
  const response=await route.fetch()
  await route.fulfill({response,json:{...await response.json(),build:'next-release'}}).catch(()=>{})
 })
 await online(memory)
 await memory.getByText('Zeichnung zuerst senden oder das Bild sichern.').waitFor()
 assert.equal(await button(memory,'Neu laden').count(),0)
 assert.deepEqual(memory.errors,[]);await memory.close()

 // The introduction goes on after sending, even if a release arrived in the meantime.
 const guest=await signIn(browser,recipient,390,844,{serviceWorkers:'block'})
 let phase=0,build
 await guest.route('**/api/state',async route=>{
  const response=await route.fetch(),json=await response.json()
  await route.fulfill({response,json:{...json,phase,build:build||json.build,entries:json.entries.slice(0,0)}}).catch(()=>{})
 })
 await guest.route('**/api/publish',route=>{phase=1;return route.fulfill({json:{ok:true}})})
 await online(guest)
 await button(guest,'Herz zeichnen').click()
 // The otters still load for a moment.
 await delay(1000)
 await line(guest,[[300,60],[400,160],[500,60]])
 build='next-release'
 await guest.getByText('Neue Version bereit').waitFor()
 await guest.locator('.send').click()
 await guest.locator('.studio').waitFor({state:'detached'})
 await guest.waitForEvent('load',{timeout:15000})
 await guest.locator('.app.gift').waitFor()
 assert.equal(await guest.locator('.studio').count(),0)
 assert.deepEqual(guest.errors,[]);await guest.close()
 console.log(engine,'· Neue Version ohne lokalen Speicher und während der Einführung OK')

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
 // A session that the server refuses for good needs a new sign-in. The login page itself does not poll.
 await page.route('**/api/state',route=>route.fulfill({status:403,json:{error:'Kein Zugang.'}}))
 await page.reload()
 await page.getByLabel('Passwort',{exact:true}).waitFor()
 await page.unroute('**/api/state')
 await page.context().clearCookies()
 let polls=0
 page.on('request',r=>{if(r.url().endsWith('/api/state'))polls++})
 await page.reload()
 await page.getByLabel('Passwort',{exact:true}).waitFor()
 await delay(8000)
 assert.equal(polls,1)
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
