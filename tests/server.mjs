import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as delay} from 'node:timers/promises'
import {handle} from '../src/server/api.ts'
import {nextCheck} from '../src/server/device.ts'
import {appOrigin,authenticate,config,sha,lockCalendar,unlockCalendar,rpc} from '../src/server/security.ts'
import {sender,recipient,defaults,swissTime} from '../src/lib/model.ts'
import sharp from 'sharp'
import {assetPack,assetPath,includedUploads,preview as pngPreview} from '../src/server/render.ts'
import {block,valid} from '../src/lib/panel.ts'
assert.match(process.env.LOVE_DIR||'',/^\.build\/test-[a-zA-Z0-9-]+$/)
assert.match(process.env.PB_ORIGIN||'',/^http:\/\/127\.0\.0\.1:824[1-9]$/)
const access=JSON.parse(readFileSync(process.env.LOVE_DIR+'/access.json'))
const cookies={},browsers={}
const send=async(path,user,body,extra={},expected=200)=>{
 const headers={origin:appOrigin(),'Content-Type':'application/json',...extra}
 if(path==='device')headers.Authorization??='Bearer '+access[user].device
 else if(cookies[user])headers.Cookie??=cookies[user]
 const req=new Request(appOrigin()+'/api/'+path,{headers,method:body?'POST':'GET',body:body&&JSON.stringify(body)})
 const res=await handle(req,path.split('?')[0].split('/'))
 if(res.status!==expected)throw new Error(path+' expected '+expected+', got '+res.status+' '+(res.headers.get('Content-Type')?.includes('json')?JSON.stringify(await res.json()).slice(0,170):''))
 return res
}
const read=async(...args)=>(await send(...args)).json()
const state=async who=>read('state',who,null,{'X-Widget-Catalog':'3'})
const delivery=async who=>{
 const res=await send('device',who)
 const data=Buffer.from(await res.arrayBuffer())
 const card={id:res.headers.get('x-card'),proof:res.headers.get('x-proof'),hash:res.headers.get('x-hash'),wait:0}
 assert.equal(sha(data),card.hash)
 assert.equal(data.length,192000)
 return {card,data}
}
await send('state',sender,null,{},401)
await send('image/m25?format=sticker',sender,null,{},401)
await send('cutout',sender,{sticker:'bad'},{},401)
await send('login',sender,{}, {origin:'https://different.invalid'},403)
{
 // PocketBase brings its own user collection. Nobody may register there.
 const res=await fetch(process.env.PB_ORIGIN+'/api/collections/users/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email:'x@example.org',password:'test-only-1',passwordConfirm:'test-only-1'})})
 assert.equal(res.status,403)
 // More strangers than places in the queue: each is refused, none takes a place.
 const Cookie='e2l='+'a'.repeat(64)
 await Promise.all(Array.from({length:60},()=>send('image/m7',sender,null,{Cookie},401)))
 for(const path of ['delete','reschedule'])await send(path,sender,{},{Cookie},401)
}
for(const user of [sender,recipient]){
 const res=await send('login',user,{user,password:access[user].password})
 const cookie=res.headers.get('set-cookie')
 assert.match(cookie,/HttpOnly/)
 cookies[user]=cookie.split(';')[0]
 browsers[user]=res.headers.getSetCookie()[1].split(';')[0]
 const me=await state(user)
 assert.equal(me.me,user);assert.equal(me.phase,0,'Bitte eine frische Testdatenbank verwenden.')
}
{
 const session=sha(cookies[recipient].split('=')[1])
 const sport=lockCalendar('test-grant','coros:'+recipient)
 await send('sport',recipient,{key:'test-garmin-key'},{},400)
 await send('coros-connect',sender,null,{'Sec-Fetch-Site':'same-origin'},400)
 await send('coros-connect',recipient,null,{'Sec-Fetch-Site':'cross-site'},400)
 for(const [who,key] of [[sender,'coros'],[recipient,'garmin']]){
  const settings={...defaults,[key]:true}
  await send('settings',who,{settings},{},403)
  await send('display-preview',who,{settings},{},400)
 }
 await rpc('sport',{session,sport})
 const linked=await state(recipient)
 assert.equal(linked.sportSet,true)
 assert.equal((await state(sender)).sportSet,false)
 assert.ok(!JSON.stringify(linked).includes(sport)&&!('sport' in linked))
 const updated=lockCalendar('test-replacement','coros:'+recipient)
 await rpc('refreshSport',{user:recipient,previous:sport,sport:updated})
 await assert.rejects(rpc('refreshSport',{user:recipient,previous:sport,sport}),{status:409})
 assert.equal((await rpc('preview',{session})).sport,updated)
 assert.deepEqual(await read('sport',recipient,{key:''}),{sportSet:false})
 await assert.rejects(rpc('refreshSport',{user:recipient,previous:updated,sport}),{status:409})
 assert.equal((await state(recipient)).sportSet,false)
 const settings={...defaults,garmin:true,sportMode:'both',pinned:['garmin'],order:['garmin',...defaults.order.filter(k=>k!=='garmin')]}
 const original=globalThis.fetch,key='test-garmin-secret'
 let refused=false
 globalThis.fetch=async (url,opts)=>{
  if(!String(url).startsWith('https://personal.connectapi.garmin.com/'))return original(url,opts)
  if(url.endsWith('/token'))return refused?new Response('',{status:401}):new Response('mock.access.token')
  if(url.includes('/activities?'))return new Response('',{status:503})
  return Response.json({calendarDate:swissTime(Date.now()).slice(0,10),totalSteps:1234})
 }
 try{
  assert.deepEqual(await read('sport',sender,{key}),{sportSet:true})
  const connected=await state(sender)
  assert.ok(connected.sportSet&&!JSON.stringify(connected).includes(key))
  const draft={...settings,layout:'both',pinned:[]}
  const image=await send('display-preview',sender,{settings:draft})
  assert.equal(image.headers.get('X-Widgets'),'garmin')
  const {width,height}=await sharp(Buffer.from(await image.arrayBuffer())).metadata()
  assert.deepEqual([width,height],[800,480])
  assert.equal((await state(sender)).sportSet,true)
  refused=true
  await send('sport',sender,{key:'test-other-secret'},{},400)
  assert.equal((await state(sender)).sportSet,false)
  refused=false
  await send('sport',sender,{key})
  assert.equal((await state(sender)).sportSet,true)
  await send('sport',sender,{key:''})
  assert.equal((await send('display-preview',sender,{settings:draft})).headers.get('X-Widgets'),'')
 }finally{globalThis.fetch=original}
 await send('settings',sender,{settings})
 const old=(await read('state',sender,null,{'X-Widget-Catalog':'2'})).settings
 assert.ok(old.order.includes('climate')&&!old.order.includes('garmin')&&!('sportMode' in old))
 assert.deepEqual(old.pinned,[])
 await send('settings',sender,{settings:{...old,pinned:null}},{},400)
 await send('settings',sender,{settings:{...old,weather:true},previousPins:old.pinned})
 assert.deepEqual((await state(sender)).settings,{...settings,weather:true})
 {
  // Four visible pins fill every place. The older page neither knows nor sees the fifth one.
  const four=['weather','agenda','news','peak'],chosen={...old,...Object.fromEntries(four.map(k=>[k,true]))}
  await send('settings',sender,{settings:{...chosen,pinned:[...four,'trip'],trip:true},previousPins:[]},{},400)
  await send('settings',sender,{settings:{...chosen,pinned:four},previousPins:four},{},409)
  await send('settings',sender,{settings:{...chosen,pinned:four.slice(1)},previousPins:[]})
  assert.deepEqual((await state(sender)).settings.pinned,[...four.slice(1),'garmin'])
  await send('settings',sender,{settings:{...chosen,pinned:four},previousPins:four.slice(1)})
  const merged=(await state(sender)).settings
  assert.ok(merged.garmin&&merged.weather)
  assert.deepEqual(merged.pinned,four)
 }
 await send('settings',sender,{settings:defaults})
 console.log('Sportkonto, Verschlüsselung, getrennte Freigaben und ältere Widget-Auswahl OK')
}
const start=await delivery(recipient)
const empty=await delivery(sender)
assert.equal(start.card.id,'welcome')
assert.equal(empty.card.id,'white')
assert.ok(empty.data.every(v=>v===17))
await send('device',recipient,empty.card,{},403)
const settings={...defaults,layout:'both',agenda:true,peak:true}
await send('settings',sender,{settings})
assert.equal((await delivery(sender)).card.hash,empty.card.hash)
await send('settings',sender,{settings:defaults})
await send('device',recipient,start.card)
await send('device',sender,empty.card)
assert.ok((await state(sender)).ready)
await send('device',sender,null,{'X-Visible':empty.card.hash},204)
const low={'X-Power':'low','X-Battery':'10'}
await send('device',sender,null,{...low,'X-Battery':'11'},400)
const reserve=await send('device',sender,null,low,204)
assert.ok(!reserve.headers.has('X-Card'))
const sleeping=await state(sender)
assert.equal(sleeping.phase,0)
assert.equal(sleeping.device.power,'low')
assert.equal(sleeping.device.runtimeHours,0)
assert.ok(!sleeping.ready&&!('batteryLog' in sleeping))
const db=new DatabaseSync(process.env.LOVE_DIR+'/pb_data/data.db',{readOnly:true})
const log=user=>JSON.parse(db.prepare('SELECT batteryLog FROM love_people WHERE person=?').get(user).batteryLog||'[]').map(p=>p[1])
for(const [mode,level] of [['battery',10],['usb',46],['usb',49],['battery',48],['live',47]]){
 await send('device',sender,null,{'X-Power':mode,'X-Battery':String(level)})
}
assert.deepEqual(log(sender),[10,-1,48])
assert.deepEqual(log(recipient),[])
db.close()
await send('device',sender,empty.card)
assert.ok((await state(sender)).ready)
console.log('Anmeldung, Origin, Gerätebindung, Startbilder und Leerlauf OK')
const bytes=await assetPack('m24')
bytes[42]=0x33
const first={kind:'post',request:randomUUID(),due:0,title:'Probe',phase:0,data:Buffer.from(bytes).toString('base64')}
await send('publish',sender,first,{},409)
await send('publish',recipient,{...first,data:'bad'}, {},400)
const post=await read('publish',recipient,first)
assert.equal(post.id,(await read('publish',recipient,first)).id)
await send('publish',recipient,{...first,title:'Konflikt'}, {},409)
assert.equal((await state(sender)).phase,2)
assert.equal((await state(recipient)).phase,4)
assert.equal((await delivery(recipient)).card.id,'welcome')
const firstFrame=await delivery(sender)
assert.equal((await state(recipient)).entries.find(e=>e.id===post.id).onDisplay,false)
assert.equal(firstFrame.card.id,post.id)
assert.deepEqual(firstFrame.data,Buffer.from(block(bytes,800)))
await send('device',sender,empty.card,{},409)
await send('device',sender,firstFrame.card)
for(const user of [sender,recipient]){
 const account=await state(user)
 assert.equal(account.entries.find(e=>e.id===post.id).onDisplay,true)
 assert.ok(!('recipient' in account))
}
assert.equal((await state(sender)).phase,2)
const reply=await read('publish',sender,{...first,phase:2,title:'Antwort',request:randomUUID()})
const back=await delivery(recipient)
assert.equal(back.card.id,reply.id)
assert.equal((await state(sender)).phase,4)
assert.equal((await state(sender)).entries.find(e=>e.id===reply.id).shown,0)
await send('device',recipient,back.card)
assert.equal((await state(recipient)).phase,4)
console.log('Erste Post, Idempotenz, Empfangsbestätigung und Antwort OK')
const when=Math.ceil(Date.now()/60000)*60000+3600000
const future={kind:'post',source:'m7',phase:4,request:randomUUID(),title:'Enten',due:when}
const resetGift=(...extra)=>execFileSync(process.execPath,['tools/reset-gift.mjs',process.env.LOVE_DIR+'/pb_data/data.db','--restart-intro',...extra],{stdio:'pipe'})
const scheduled=await read('publish',recipient,future)
assert.throws(resetGift)
assert.throws(()=>resetGift('--keep-planned=2'))
assert.throws(()=>resetGift('--keep-planned=1','--clear-post=1'))
resetGift('--keep-planned=1')
assert.equal((await state(recipient)).phase,0)
assert.equal((await delivery(sender)).card.id,'white')
assert.equal((await delivery(recipient)).card.id,'welcome')
await send('skip',sender,{phase:0})
assert.equal((await state(recipient)).entries.find(e=>e.id===scheduled.id).due,when)
assert.equal((await state(sender)).phase,4)
assert.ok(!(await state(sender)).entries.some(e=>e.id===scheduled.id))
assert.equal((await delivery(sender)).card.id,post.id)
await send('image/'+scheduled.id,sender,null,{},404)
await send('publish',recipient,{...future,request:randomUUID()}, {},409)
const update={id:scheduled.id,version:1,due:when+60000,future:true}
await send('reschedule',sender,update,{},404)
await send('reschedule',recipient,update)
await send('reschedule',recipient,update,{},409)
await send('delete',recipient,{...update,version:2})
const upload={kind:'motif',phase:4,request:randomUUID(),title:'Hai',category:'Insider',due:0,sticker:readFileSync(assetPath('m4')).toString('base64')}
const entriesBefore=(await state(recipient)).entries
await send('cutout',sender,{sticker:'bad'}, {},400)
const cut=await send('cutout',sender,upload)
assert.equal(cut.headers.get('Content-Type'),'image/webp')
const cutout=Buffer.from(await cut.arrayBuffer())
assert.deepEqual((await state(recipient)).entries,entriesBefore)
for(const invalid of [{kind:'post'},{phase:0},{source:'m7'},{data:first.data},{due:when}]){
 await send('publish',sender,{...upload,...invalid},{},400)
}
upload.sticker=cutout.toString('base64')
const sticker=await read('publish',sender,upload)
assert.equal((await read('publish',sender,upload)).id,sticker.id)
assert.equal((await state(recipient)).entries.filter(e=>e.id===sticker.id&&e.category==='Insider').length,1)
for(const format of ['original','sticker','thumb']){
 const res=await send('image/'+sticker.id+'?format='+format,recipient)
 assert.equal(res.headers.get('Content-Type'),'image/webp')
 const result=Buffer.from(await res.arrayBuffer())
 if(format==='thumb')assert.ok((await sharp(result).metadata()).height<=240)
 else assert.deepEqual(result,cutout)
}
const stickerPack=Buffer.from(await (await send('image/'+sticker.id+'?format=pack',recipient)).arrayBuffer())
assert.ok(valid(stickerPack))
const sentSticker=await read('publish',sender,{...future,source:sticker.id,due:0,request:randomUUID()})
await send('delete',recipient,{id:sticker.id,version:1,future:false},{},404)
await send('delete',sender,{id:sticker.id,version:1,future:false})
await send('image/'+sticker.id+'?format=original',recipient,null,{},404)
assert.equal((await send('image/'+sentSticker.id+'?format=original',recipient)).headers.get('Content-Type'),'image/png')
assert.deepEqual(Buffer.from(await (await send('image/'+sentSticker.id+'?format=pack',recipient)).arrayBuffer()),stickerPack)
await send('delete',sender,{id:sentSticker.id,version:1,future:false})
console.log('Vorschau ohne Speichern, Sticker in Originalgrösse, gemeinsame Kategorie und unabhängige Post OK')
const publishMotif={...first,kind:'motif',phase:4,request:randomUUID()}
for(const category of [false,'','ALLE','a'.repeat(37),'x\ny'])await send('publish',recipient,{...publishMotif,category},{},400)
const motif=await read('publish',recipient,{...publishMotif,category:'  Zum   Lachen  '})
assert.ok((await state(sender)).entries.some(e=>e.id===motif.id&&e.category==='Zum Lachen'))
await send('publish',recipient,{...publishMotif,category:'Tiere'},{},409)
await send('delete',sender,{id:motif.id,future:false,version:1},{},404)
const copy=await read('publish',sender,{...future,source:motif.id,due:0,request:randomUUID()})
await send('delete',recipient,{id:motif.id,version:1,future:false})
assert.equal((await send('image/'+copy.id+'?format=pack',recipient)).headers.get('Content-Type'),'application/octet-stream')
console.log('Terminprivatsphäre, Versionsschutz, Verschieben, Löschen und unabhängige Vorlage OK')
await send('settings',sender,{settings,calendar:'http://127.0.0.1/private'}, {},400)
{
 const shared={...settings,calendarSource:'shared'}
 const url='https://caldav.icloud.com/published/2/'+'a'.repeat(32)
 const setup=(input,...args)=>execFileSync(process.execPath,['tools/shared-calendar.mjs',...args],{input,stdio:'pipe'})
 const stored=()=>JSON.parse(readFileSync(process.env.LOVE_DIR+'/server.json','utf8')).sharedCalendar
 await send('settings',sender,{settings:{...settings,calendarSource:'other'}},{},400)
 await send('settings',sender,{settings:shared},{},400)
 assert.throws(()=>setup('http://127.0.0.1/private'))
 setup(url)
 config().sharedCalendar=stored()
 assert.equal(unlockCalendar(stored()),url)
 assert.ok(!stored().includes(url))
 for(const person of [sender,recipient]){
  const account=await state(person)
  assert.equal(account.sharedCalendarSet,true)
  assert.equal(account.settings.calendarSource,person===sender?'personal':'shared')
  assert.equal(account.settings.layout,'full')
  assert.ok(!JSON.stringify(account).includes(url)&&!JSON.stringify(account).includes(stored()))
 }
 await send('settings',sender,{settings:{...defaults},calendar:url})
 await send('settings',sender,{settings:shared,calendar:''},{},400)
 await send('settings',sender,{settings:shared})
 const saved=await state(sender)
 assert.equal(saved.settings.calendarSource,'shared')
 assert.equal(saved.calendarSet,true)
 assert.equal((await state(recipient)).calendarSet,false)
 const pair={...shared,peak:false,ski:true,resort:'Berg am See',skiId:'berg-3499',pinned:['agenda','ski']}
 const fetch=globalThis.fetch
 globalThis.fetch=(resource,opts)=>String(resource)===url||String(resource).startsWith('https://snow.myswitzerland.com/')?
  Promise.resolve(new Response('',{status:503})):fetch(resource,opts)
 try{
  await send('settings',sender,{settings:pair,previousPins:'agenda'},{},400)
  await send('settings',sender,{settings:pair,previousPins:['ski','ski']},{},400)
  await send('settings',sender,{settings:pair,previousPins:saved.settings.pinned})
  await send('settings',sender,{settings:pair,previousPins:pair.pinned.toReversed()})
  await send('settings',sender,{settings:pair,previousPins:['agenda','news']},{},409)
  await send('settings',sender,{settings:{...defaults},calendar:'',previousPins:saved.settings.pinned},{},409)
  // After a rollback the row can still contain a pinned widget that this release does not know.
  const people=new DatabaseSync(process.env.LOVE_DIR+'/pb_data/data.db',{timeout:5000})
  const row=people.prepare('SELECT id,settings FROM love_people WHERE person=?').get(sender),raw=JSON.parse(row.settings)
  const store=value=>people.prepare('UPDATE love_people SET settings=? WHERE id=?').run(JSON.stringify(value),row.id)
  store({...raw,birthday:true,order:['birthday',...raw.order],pinned:['birthday',...raw.pinned]})
  const rolledBack=(await state(sender)).settings
  assert.deepEqual(rolledBack.pinned,pair.pinned)
  await send('settings',sender,{settings:rolledBack,previousPins:rolledBack.pinned})
  await send('settings',sender,{settings:rolledBack,previousPins:['agenda','news']},{},409)
  store(raw);people.close()
  const afterConflict=await state(sender)
  assert.deepEqual(afterConflict.settings.pinned,pair.pinned)
  assert.equal(afterConflict.calendarSet,true)
  const preview=await send('display-preview',sender,{settings:pair})
  assert.equal(preview.headers.get('X-Widgets'),'agenda,ski')
  assert.equal(preview.headers.get('X-Calendar'),'unavailable')
  const panel=await send('device',sender)
  assert.equal(panel.headers.get('X-Layout'),'right')
  assert.ok((await pngPreview(new Uint8Array(await panel.arrayBuffer()))).equals(Buffer.from(await preview.arrayBuffer())))
  assert.equal((await send('device',sender,null,{'X-Full':'1'})).headers.get('X-Layout'),'full')
  assert.deepEqual((await state(sender)).settings.pinned,pair.pinned)
  assert.equal((await send('device',sender)).headers.get('X-Layout'),'right')
 }finally{globalThis.fetch=fetch}
 await send('settings',sender,{settings:{...defaults},calendar:''})
 setup('','--remove')
 delete config().sharedCalendar
 assert.equal(stored(),undefined)
 assert.equal((await state(recipient)).sharedCalendarSet,false)
}
await send('settings',sender,{settings})
assert.equal((await state(recipient)).settings.layout,'full')
assert.equal((await send('device',sender)).headers.get('x-layout'),'bottom')
assert.equal((await send('device',sender,null,{'X-Full':'1'})).headers.get('x-layout'),'full')
assert.ok((await state(sender)).device.widgetsHidden)
assert.equal((await state(sender)).settings.layout,'both')
assert.equal((await state(recipient)).device.widgetsHidden,false)
assert.equal((await send('device',sender)).headers.get('x-layout'),'bottom')
assert.equal((await state(sender)).device.widgetsHidden,false)
const previewResponse=await send('display-preview',sender,{settings})
assert.equal(previewResponse.headers.get('Content-Type'),'image/png')
assert.equal(previewResponse.headers.get('X-Widgets'),'peak')
assert.equal(previewResponse.headers.get('X-Calendar'),'unavailable')
const confirmed=(await delivery(sender)).card
await send('device',sender,confirmed)
const held={'X-Power':'usb','X-Visible':confirmed.hash,'X-Widget-Wait':'73','X-Full':'1'}
{
 for(const seconds of ['-1','1.5','361','NaN'])await send('device',sender,null,{...held,'X-Widget-Wait':seconds},400)
 const unchanged=await send('device',sender,null,{...held,'X-Full':'0'},204)
 assert.ok(Number(unchanged.headers.get('X-Next'))>=1800)
 for(const seconds of [1,73,180,360]){
  const delayed=await send('device',sender,null,{...held,'X-Widget-Wait':String(seconds)},204)
  assert.equal(delayed.headers.get('X-Hash'),confirmed.hash)
  assert.equal(delayed.headers.get('X-Next'),String(seconds))
  assert.equal((await state(sender)).device.wait,0)
 }
 const full=await send('device',sender,null,{...held,'X-Widget-Wait':'0'})
 assert.equal(full.headers.get('X-Layout'),'full')
 assert.notEqual(full.headers.get('X-Hash'),confirmed.hash)
 const old=await send('device',sender,null,{'X-Visible':confirmed.hash,'X-Full':'1'})
 assert.equal(old.headers.get('X-Hash'),full.headers.get('X-Hash'))
 const plain={id:confirmed.id,hash:full.headers.get('X-Hash'),proof:full.headers.get('X-Proof'),wait:0}
 await send('device',sender,plain)
 const waiting=await send('device',sender,null,{...held,'X-Visible':plain.hash,'X-Full':'0'},204)
 assert.equal(waiting.headers.get('X-Next'),'73')
 assert.equal(waiting.headers.get('X-Hash'),plain.hash)
 await send('device',sender,confirmed)
 console.log('Widgetreserve, Vollbild, unveränderte Abrufe und ältere Firmware OK')
}
if(process.env.CLOCK_TEST==='1'){
 const due=Math.ceil((Date.now()+8000)/60000)*60000
 const timed=await read('publish',recipient,{...future,request:randomUUID(),due})
 // On battery a display sleeps from one to five. On the cable this check works at any hour.
 const before=await send('device',sender,null,{...held,'X-Widget-Wait':'1'},204)
 assert.equal(before.headers.get('X-Card'),post.id)
 const seconds=Number(before.headers.get('X-Next'))
 assert.ok(seconds>0&&seconds<=69&&Math.abs(seconds*1000+Date.now()-due)<2500)
 await send('image/'+timed.id+'?format=pack',sender,null,{},404)
 assert.equal((await state(sender)).entries.some(e=>e.id===timed.id),false)
 console.log('Noch privat, nächster Kontakt in',seconds,'Sekunden')
 await delay(Math.max(0,due-Date.now()+100))
 const priority=await send('device',sender,null,held)
 assert.equal(priority.headers.get('X-Card'),timed.id)
 const released=await delivery(sender)
 assert.equal(released.card.id,timed.id)
 const entry=async()=>(await state(sender)).entries.find(e=>e.id===timed.id)
 assert.equal((await entry()).shown,0)
 await send('device',sender,released.card)
 assert.ok((await entry()).shown>=due)
 console.log('Pünktliche Freigabe auf dem Testserver und separate Empfangsbestätigung OK')
}
for(const item of (await state(sender)).entries.filter(e=>e.author===recipient&&e.kind==='post')){
 await send('delete',sender,{id:item.id,future:false,version:item.version})
}
const noPost=await delivery(sender)
assert.equal(noPost.card.id,'white')
assert.notEqual(noPost.card.hash,empty.card.hash)
assert.equal((await send('device',sender,null,{'X-Full':'1'})).headers.get('x-hash'),empty.card.hash)
assert.equal((await send('device',sender)).headers.get('x-layout'),'bottom')
const archive=await state(sender)
resetGift()
assert.throws(resetGift)
assert.equal((await state(sender)).phase,0)
assert.equal((await state(recipient)).entries.length,0)
for(const [user,id] of [[recipient,'welcome'],[sender,'white']]){
 const frame=await delivery(user)
 assert.equal(frame.card.id,id)
 await send('device',user,frame.card)
}
assert.ok((await state(sender)).ready)
await send('skip',sender,{phase:0})
const restored=await state(sender)
assert.deepEqual(restored.entries,archive.entries.map(e=>e.kind==='post'?{...e,onDisplay:false}:e))
assert.deepEqual(restored.settings,archive.settings)
console.log('Erneute Einführung, Startbilder und Erhalt von Einstellungen, Post und Sitzungen OK')
assert.equal(includedUploads.size,4)
for(const n of [25,26,27,28]){
 const id='m'+n
 for(const format of ['original','sticker']){
  const res=await send('image/'+id+'?format='+format,recipient)
  assert.equal(res.headers.get('Content-Type'),'image/webp')
  assert.ok(Buffer.from(await res.arrayBuffer()).equals(readFileSync(assetPath(id))))
 }
 assert.ok(valid(await assetPack(id)))
}
await send('image/m29',recipient,null,{},400)
const keep=await read('publish',sender,{...upload,request:randomUUID()})
const promoted=[...includedUploads][0]
const localDb=new DatabaseSync(process.env.LOVE_DIR+'/pb_data/data.db',{timeout:5000})
const changeId=localDb.prepare('UPDATE love_entries SET id=? WHERE id=?')
assert.equal(changeId.run(promoted,keep.id).changes,1)
assert.ok(!(await state(sender)).entries.some(e=>e.id===promoted))
await send('image/'+promoted+'?format=sticker',recipient)
await send('delete',sender,{id:promoted,version:1,future:false},{},400)
assert.equal(changeId.run(keep.id,promoted).changes,1)
const latest=await read('publish',sender,{...future,source:'m25',request:randomUUID(),due:0})
const visible=async()=> (await state(sender)).entries.filter(e=>e.onDisplay&&e.author===sender).map(e=>e.id)
const received=await delivery(recipient)
assert.equal(received.card.id,latest.id)
await send('device',recipient,received.card)
assert.deepEqual(await visible(),[latest.id])
const newer=await read('publish',sender,{...future,source:'m26',request:randomUUID(),due:0})
assert.deepEqual(await visible(),[latest.id])
const instant=await send('device',recipient,null,{'X-Visible':received.card.hash,'X-Widget-Wait':'180'})
assert.equal(instant.headers.get('X-Card'),newer.id)
const arrived=await delivery(recipient)
assert.equal(arrived.card.id,newer.id)
await send('device',recipient,arrived.card)
assert.deepEqual(await visible(),[newer.id])
const report=localDb.prepare('UPDATE love_people SET power=?,seen=? WHERE person=?')
const seen=Date.now()
report.run('live',seen,recipient)
assert.equal((await state(recipient)).device.expected,seen+10000)
const last=seen-3*60000
report.run('live',last,recipient)
assert.equal((await state(recipient)).device.expected,last+nextCheck(last,0)*1000)
assert.deepEqual(await visible(),[newer.id])
report.run('usb',seen-31*60000,recipient)
assert.deepEqual(await visible(),[])
localDb.close()
await send('device',recipient,arrived.card)
assert.deepEqual(await visible(),[newer.id])
await send('device',recipient,null,low,204)
assert.deepEqual(await visible(),[])
const beforeReset=await state(sender)
const count=beforeReset.entries.filter(e=>e.kind==='post').length
assert.throws(()=>resetGift('--clear-post='+(count-1)))
assert.deepEqual((await state(sender)).entries,beforeReset.entries)
resetGift('--clear-post='+count)
assert.equal((await state(recipient)).phase,0)
await send('skip',sender,{phase:0})
const afterReset=await state(sender)
assert.deepEqual(afterReset.settings,beforeReset.settings)
assert.deepEqual(afterReset.entries.map(e=>e.id),[keep.id])
await send('image/'+keep.id+'?format=sticker',recipient)
await send('image/'+latest.id,sender,null,{},404)
console.log('Katalog, aktuelle Anzeige, getrennte Gerätetasten und Leeren nur der Post OK')
resetGift()
const freshHeart=await read('publish',recipient,{...first,request:randomUUID()})
await send('delete',recipient,{id:freshHeart.id,version:1,future:false},{},409)
const followUp=user=>read('publish',user,{...future,due:0,request:randomUUID()})
const fromRecipient=await followUp(recipient)
const freshReply=await read('publish',sender,{...first,phase:2,request:randomUUID()})
const fromSender=await followUp(sender)
for(const [owner,opening,second] of [[recipient,freshReply,fromSender],[sender,freshHeart,fromRecipient]]){
 const frame=await delivery(owner)
 assert.equal(frame.card.id,opening.id)
 await send('device',owner,frame.card)
 assert.equal((await delivery(owner)).card.id,second.id)
}
console.log('Die erste Karte und ihre Antwort kommen auch bei schneller Folgepost zuerst an')
{
 const settings={...defaults,climate:true,climateCoach:false,layout:'both'}
 const sample={'X-Temperature':'21.4','X-Humidity':'43.2','X-Climate-Age':'26'}
 assert.equal((await state(sender)).climate,null)
 assert.equal((await state(recipient)).settings.climateCoach,true)
 await send('settings',sender,{settings})
 await send('device',sender,null,{...sample,Authorization:'Bearer '+'a'.repeat(64)},401)
 const missing=await send('display-preview',sender,{settings})
 assert.equal(missing.headers.get('X-Widgets'),'climate')
 assert.equal((await state(sender)).climate,null)
 const panel=await send('device',sender,null,sample)
 const own=await state(sender)
 assert.ok(own.settings.order.includes('climate'))
 const old=await read('state',sender)
 assert.ok(!old.settings.order.includes('climate'))
 // A page from an earlier release leaves out what it does not know. Its own change counts, the rest stays.
 const {climate:_,...known}=old.settings
 await send('settings',sender,{settings:{...known,smart:!known.smart},previousPins:known.pinned})
 const merged=(await state(sender)).settings
 assert.equal(merged.climate,own.settings.climate)
 assert.deepEqual(merged.order.toSorted(),own.settings.order.toSorted())
 assert.equal(merged.smart,!known.smart)
 await send('settings',sender,{settings:own.settings})
 assert.deepEqual((await state(sender)).settings,own.settings)
 assert.equal(own.climate.temperature,21.4)
 assert.equal(own.climate.humidity,43.2)
 assert.equal(own.climate.advice,null)
 assert.ok(own.climate.dewPoint>8&&own.climate.dewPoint<9)
 assert.equal(own.device.seen-own.climate.at,26000)
 assert.ok(!('indoor' in own)&&!('recipient' in own))
 assert.equal((await state(recipient)).climate,null)
 const preview=await send('display-preview',sender,{settings})
 const frame=Buffer.from(await panel.arrayBuffer())
 assert.equal(panel.headers.get('X-Layout'),'bottom')
 const rendered=await pngPreview(frame)
 assert.deepEqual(Buffer.from(await preview.arrayBuffer()),rendered)
 assert.notDeepEqual(Buffer.from(await missing.arrayBuffer()),rendered)
 await send('device',sender,{id:panel.headers.get('x-card'),proof:panel.headers.get('x-proof'),hash:sha(frame),wait:0})
 for(const update of [{},{'X-Temperature':'-5'}, {...sample,'X-Humidity':'NaN'}, {...sample,'X-Temperature':'30','X-Climate-Age':'200'}]){
  await send('device',sender,null,{...update,'X-Visible':sha(frame)},204)
  assert.deepEqual((await state(sender)).climate,own.climate)
 }
 await send('device',sender,null,{...low,...sample,'X-Temperature':'19.0'},204)
 assert.deepEqual((await state(sender)).climate,own.climate)
 await send('settings',recipient,{settings:{...defaults,climateCoach:false}})
 await send('device',recipient,null,{'X-Temperature':'0.0','X-Humidity':'0'})
 assert.equal((await state(recipient)).climate.temperature,0)
 assert.equal((await state(recipient)).climate.dewPoint,null)
 assert.deepEqual((await state(sender)).climate,own.climate)
 console.log('SHT40, verspätete Messung, getrennte Raumdaten, Widget, Vorschau und alte Firmware OK')
}
{
 const {card}=await delivery(sender)
 await send('device',sender,card)
 const displayed=async()=> (await state(sender)).entries.find(e=>e.id===card.id)
 const before=await displayed()
 const air={id:'air',base:card.id,user:sender,hash:sha('coach'),wait:0,started:Date.now()}
 await send('device',sender,{...card,id:'air'},{},403)
 await assert.rejects(rpc('ack',{...air,started:Date.now()-900000}),{status:409})
 await assert.rejects(rpc('ack',{...air,base:'white'}),{status:409})
 await rpc('ack',air)
 await rpc('ack',air)
 assert.deepEqual(await displayed(),{...before,onDisplay:false})
 await send('device',sender,card)
 assert.deepEqual(await displayed(),before)
 await followUp(recipient)
 await assert.rejects(rpc('ack',air),{status:409})
 console.log('Lüftcoach, verspätete Quittung, Kartenstatus und neu eingetroffene Post OK')
}
{
 // A phone that loses its signal keeps its request open. The other person can still send.
 let upload
 const body=new ReadableStream({start(c){upload=c;c.enqueue(new TextEncoder().encode('{"request":"'))}})
 const stalled=handle(new Request(appOrigin()+'/api/publish',{method:'POST',body,duplex:'half',
  headers:{origin:appOrigin(),'Content-Type':'application/json',Cookie:cookies[recipient]}}),['publish'])
 await delay(300)
 const started=Date.now()
 await read('publish',sender,{...future,source:'m7',due:0,request:randomUUID()})
 assert.ok(Date.now()-started<5000)
 upload.close()
 assert.equal((await stalled).status,400)
 const policy=async(...args)=>(await send(...args)).headers.get('Cache-Control')
 assert.equal(await policy('state',sender),'private, no-store')
 for(const path of ['device','image/m7?format=thumb'])assert.equal(await policy(path,sender),'private, no-store, no-transform')
 // An outage names route, type and code. It never names content.
 const {PB_ORIGIN}=process.env,log=console.error,lines=[]
 process.env.PB_ORIGIN='http://127.0.0.1:8299'
 console.error=(...args)=>lines.push(args)
 try{
  await send('state',sender,null,{},503)
  await send('image/m7?format=thumb',sender,null,{},503)
 }finally{process.env.PB_ORIGIN=PB_ORIGIN;console.error=log}
 assert.deepEqual(lines.map(l=>l.slice(0,4)),[['ink4fun request failed','GET','state','TypeError'],['ink4fun request failed','GET','image','TypeError']])
 assert.ok(lines.every(l=>l.length===5&&/^[A-Z_]+$/.test(l[4])))
 console.log('Hängender Upload, Kompression und Fehlerprotokoll OK')
}
{
 // A new password ends every session, including one from a release that stored no key.
 const token='b'.repeat(64),account=config().users[sender],{password}=account
 const old=await fetch(process.env.PB_ORIGIN+'/api/eink/internal',{method:'POST',headers:{'Content-Type':'application/json','X-Love-Internal':config().internal},
  body:JSON.stringify({action:'login',user:sender,session:sha(token)})})
 assert.equal(old.status,200)
 const legacy={Cookie:'e2l='+token}
 await send('state',sender,null,legacy)
 account.password='0'.repeat(64)
 try{
  await send('state',sender,null,{},401)
  await send('state',sender,null,legacy,401)
  await send('state',recipient)
 }finally{account.password=password}
 await send('state',sender)
 await send('logout',sender,{},legacy)
}
await send('logout',sender,{})
await send('state',sender,null,{},401)
console.log('Individuelle Einstellungen, Vorschau, Abmeldung und Sitzungswiderruf OK')

// In-process fixtures only. One account's cooldown must not prevent the other
// account signing in, or prevent a frame being delivered.
{
 const clock=Date.now
 let now=clock()+61000
 Date.now=()=>now
 try{
  const miss=()=>send('login',sender,{user:sender,password:'invalid test fixture'},{},401)
  for(let i=0;i<5;i++)await miss()
  const valid={user:sender,password:access[sender].password}
  const limited=await send('login',sender,valid,{},429)
  assert.equal(limited.headers.get('retry-after'),'60')
  assert.equal(limited.headers.get('cache-control'),'no-store')
  // Strangers can use up these attempts. A browser that signed in before has its own.
  await send('login',sender,valid,{Cookie:browsers[sender]})
  await send('login',sender,valid,{Cookie:browsers[recipient]},429)
  await send('login',recipient,{user:recipient,password:access[recipient].password})
  await send('device',sender,null,{'X-Power':'low','X-Battery':'7'},204)
  now+=59001
  assert.equal((await send('login',sender,valid,{},429)).headers.get('retry-after'),'1')
  now+=999
  await send('login',sender,valid)
  // Two taps on the same login may start only one derivation. The other user can sign in in parallel.
  await Promise.all([
   authenticate(sender,valid.password),
   assert.rejects(authenticate(sender,valid.password),{status:429,retryAfter:1}),
   authenticate(recipient,access[recipient].password)
  ])
 }finally{Date.now=clock}
 console.log('Getrennte Anmeldegrenzen, Gerätezugriff und automatische Freigabe OK')
}
