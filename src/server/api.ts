import {readFile} from 'node:fs/promises'
import sharp from 'sharp'
import {appOrigin,authenticate,browserProof,check,config,createSession,json,lockCalendar,Problem,rpc,settingsOf,sha,storedSettings,verifyOrigin} from './security.ts'
import {finishLogin,loginRedirect} from './pocketid.ts'
import {type Account,type Device,type Person,type Widget,defaults,widgets,widgetLimit,isBuiltIn,categoryKey,fallbackCategory,liveContact,sportFor} from '../lib/model.ts'
import {setSport} from './sport.ts'
import {corosAuth} from './coros.ts'
import {rejected} from './feed.ts'
import {block,packSize,valid} from '../lib/panel.ts'
import {assetPack,assetPath,decodePack,imagePack,includedUploads,preview} from './render.ts'
import {build} from './build.ts'
import {device,nextCheck} from './device.ts'
import {airReceipt,airSeconds} from './air.ts'
import {runtimeHours} from './battery.ts'
import {stickerPng,uploadedSticker} from './sticker.ts'
import {processUpload,processPreview} from './image-work.ts'
import {calendarLink} from './calendar.ts'
import {displayPreview} from './widgets.ts'
import {clearCalendars,places,roomStatus,snowStations,sources,stations} from './sources.ts'
import type {Room} from './room.ts'
import {municipalities} from './votes.ts'
import {regions,resorts,waterStations} from './regions.ts'

const lookups={places,stations,'snow-stations':snowStations,regions,resorts,waters:waterStations,municipalities}

const cardId=/^[a-z0-9]{15}$/
type Receiver=Pick<Device,'seen'|'power'|'ack'>
const secure=()=>appOrigin().startsWith('https://')
const cookieName=()=>secure()?'__Host-e2l':'e2l'
const browserCookie=()=>cookieName()+'-browser'
function cookie(value:string,name=cookieName(),days=60){
 return name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(value?days*86400:0)+(secure()?'; Secure':'')
}
const readCookie=(req:Request,name:string)=>req.headers.get('cookie')?.split(/;\s*/).find(v=>v.startsWith(name+'='))?.split('=')[1]||''
function sessionId(req:Request){
 const token=readCookie(req,cookieName())
 if(!/^[a-f0-9]{64}$/.test(token))throw new Problem(401,'Bitte anmelden.')
 return sha(token)
}
const media=(data:Uint8Array,type='image/png')=>new Response(new Uint8Array(data),{headers:{'Content-Type':type}})
async function image(req:Request,session:string,id:string){
 const format=new URL(req.url).searchParams.get('format')||'preview'
 check(['original','preview','thumb','pack','sticker'].includes(format))
 let pack
 if(isBuiltIn(id)){
  const file=assetPath(id)
  if(format==='sticker'||format==='original'){
   const source=await readFile(file)
   if(file.endsWith('.webp'))return media(source,'image/webp')
   return media(format==='sticker'?await stickerPng(source):source)
  }
  if(format==='thumb')return media(await sharp(file).resize(400,240,{fit:'contain',background:'white'}).webp({quality:88}).toBuffer(),'image/webp')
  pack=await assetPack(id)
 }else{
  check(cardId.test(id))
  const photo=await rpc<{data:string;sticker?:string}>('picture',{session,id,sticker:['thumb','original','sticker'].includes(format)})
  if(photo.sticker){
   const source=Buffer.from(photo.sticker,'base64')
   const bytes=format==='thumb'?await sharp(source).resize(400,240,{fit:'inside',withoutEnlargement:true}).webp({quality:88}).toBuffer():source
   return media(bytes,'image/webp')
  }
  pack=decodePack(photo.data)
 }
 if(format==='pack')return media(pack,'application/octet-stream')
 const png=await preview(block(pack,800),format==='thumb')
 return media(format==='sticker'?await stickerPng(png):png)
}
function upload(value:unknown){
 check(typeof value==='string'&&value.length===packSize/3*4&&/^[A-Za-z0-9+/]+$/.test(value)&&valid(Buffer.from(value,'base64')),'Bildformat ungültig.')
 return value
}
function integer(n:unknown,max=Number.MAX_SAFE_INTEGER){
 check(typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max)
 return n
}
function date(ms:unknown){
 const n=integer(ms,Date.UTC(2100,0,1))
 check(n%60000===0,'Bitte eine ganze Minute wählen.')
 return n
}
async function route(req:Request,parts:string[]){
 const post=req.method==='POST'
 const [action,id]=parts
 check(parts.length===(action==='image'?2:1))
 if(action==='device')return device(req)
 if(action==='auth'&&!post)return Response.json({pocketId:!!config().pocketId})
 if(action==='pocket-id'&&!post)return loginRedirect()
 if(action==='callback'&&!post)return finishLogin(req,async who=>cookie(await createSession(who)))
 if(post)verifyOrigin(req)
 if(action==='login'&&post){
  const {user,password}=await json(req,1024)
  const token=await authenticate(user,password,readCookie(req,browserCookie()))
  return Response.json({ok:true},{headers:[['Set-Cookie',cookie(token)],['Set-Cookie',cookie(browserProof(user as Person),browserCookie(),400)]]})
 }
 const session=sessionId(req)
 if(!post&&(action==='coros-connect'||action==='coros-callback')){
  const {me}=await rpc<Pick<Account,'me'>>('identity',{session})
  check(sportFor(me)==='coros')
  return corosAuth(req,session,action==='coros-callback')
 }
 if(!post){
  if(action==='state'||action==='headlines'){
   const {batteryLog,recipient,indoor,...me}=await rpc<Omit<Account,'climate'>&Room&{batteryLog:string;recipient:Receiver}>('state',{session})
   const settings=storedSettings(me.settings)
   if(action==='state'){
    me.entries=me.entries.filter(e=>e.kind!=='motif'||!includedUploads.has(e.id))
    if(rejected.has(sportFor(me.me)))me.sportSet=false
    const d=me.device
    d.runtimeHours=runtimeHours(JSON.parse(batteryLog||'[]'),d.battery,me.time)
    const expected=(r:Receiver)=>r.seen+(r.power==='usb'||liveContact(r,me.time)?10:r.ack==='air'?airSeconds:nextCheck(r.seen,0))*1000
    d.expected=expected(d)
    if(d.ack==='air'){
     const receipt=airReceipt(me.me,d.hash)
     if(receipt)d.expected=Math.min(d.expected,receipt.started+airSeconds*1000)
     if(!receipt||me.time>=receipt.started+airSeconds*1000)d.ack=''
    }
    const visible=(r:Receiver)=>r.power!=='low'&&me.time<=expected(r)+30*60000?r.ack:''
    const sent=visible(recipient),received=visible(d)
    for(const e of me.entries)if(e.kind==='post')e.onDisplay=!!e.shown&&e.id===(e.author===me.me?sent:received)
    const sharedCalendarSet=!!config().sharedCalendar
    if(sharedCalendarSet&&!me.calendarSet&&!Object.hasOwn(me.settings,'calendarSource'))settings.calendarSource='shared'
    const climate=await roomStatus({me:me.me,indoor},settings,me.time)
    // Older PWAs render every icon returned by this route.
    const catalog=req.headers.get('X-Widget-Catalog')
    if(catalog!=='3'){
     const known=(k:Widget)=>k!=='garmin'&&k!=='coros'&&(catalog==='2'||k!=='climate')
     settings.order=settings.order.filter(known)
     settings.pinned=settings.pinned.filter(known)
     const {garmin,coros,sportMode,...legacy}=settings
     return Response.json({...me,settings:legacy,sharedCalendarSet,climate,build})
    }
    return Response.json({...me,settings,sharedCalendarSet,climate,build})
   }
   const widget=new URL(req.url).searchParams.get('widget')
   const show=(key:Widget)=>widget?widget===key:settings.layout!=='full'&&settings[key]
   const {news,peak,apod,air,trip,votes}=await sources({...defaults,news:show('news'),peak:show('peak'),trip:show('trip'),air:show('air'),apod:show('apod'),
    latitude:settings.latitude,longitude:settings.longitude,votes:show('votes'),level:settings.level,townId:settings.townId,town:settings.town,canton:settings.canton},'',me.time,true)
   const info=(photo?:typeof apod)=>photo&&{link:photo.link,title:photo.title+' · '+photo.credit}
   return Response.json({news,peak,trip,air:info(air),apod:info(apod),votes})
  }
  if(action==='image'){
   // Only signed-in people may take a place in the queue.
   await rpc('identity',{session})
   return processPreview(req.signal,()=>image(req,session,id))
  }
 }else{
  if(action==='sport'){
   const {me}=await rpc<Pick<Account,'me'>>('identity',{session})
   const {key}=await json(req,2300)
   await setSport(session,me,key)
   return Response.json({sportSet:!!key})
  }
  if(Object.hasOwn(lookups,action)){
   await rpc('identity',{session})
   const {name}=await json(req,512)
   check(typeof name==='string'&&name.trim().length>=2&&name.length<=60)
   return Response.json(await lookups[action as keyof typeof lookups](name))
  }
  if(action==='logout'){
   try{await rpc('logout',{session})}catch(e){if(!(e instanceof Problem&&e.status===401))throw e}
   return Response.json({ok:true},{headers:{'Set-Cookie':cookie('')}})
  }
  if(action==='skip'){
   const q=await json(req)
   return Response.json(await rpc('skip',{session,phase:integer(q.phase,3)}))
  }
  if(action==='settings'||action==='display-preview'){
   const q=await json(req)
   const sent=q.settings as Partial<Account['settings']>|undefined,order=sent?.order
   if(Array.isArray(order)&&widgets.some(k=>!order.includes(k))){
    // A page from an earlier release does not know every widget. The stored choice stays for the others.
    const stored=storedSettings((await rpc<Account>('state',{session})).settings)
    const hiddenPins=stored.pinned.filter(k=>!order.includes(k))
    check(sent?.pinned===undefined||Array.isArray(sent.pinned))
    // That page cannot see that all places are taken. Its own choice wins over a hidden pin.
    const withHidden=(pins:unknown[])=>[...pins,...hiddenPins].slice(0,Math.max(widgetLimit,pins.length))
    const pinned=sent?.pinned?withHidden(sent.pinned):stored.pinned
    if(Array.isArray(q.previousPins))q.previousPins=withHidden(q.previousPins)
    let i=0
    q.settings={...stored,...sent,pinned,order:stored.order.map(k=>order.includes(k)?order[i++]:k)}
    check(i===order.length)
   }
   const settings=settingsOf(q.settings)
   if(settings.calendarSource==='shared'){
    check(q.calendar===undefined)
    check(!settings.agenda||settings.layout==='full'||config().sharedCalendar,'Der gemeinsame Kalender ist nicht eingerichtet.')
   }
   const calendar=q.calendar===undefined?undefined:lockCalendar(calendarLink(q.calendar))
   if(action==='display-preview'){
     const current=await rpc<Room&{calendar:string;data:string}>('preview',{session})
     check(!settings[sportFor(current.me)==='garmin'?'coros':'garmin'],'Falsches Sportkonto.')
     const {png,visible,calendarIssue}=await processPreview(req.signal,()=>displayPreview(settings,calendar??current.calendar,current.data,current))
     const image=media(png)
     image.headers.set('X-Widgets',visible.join(','))
     if(calendarIssue)image.headers.set('X-Calendar',calendarIssue)
     return image
   }
   const {previousPins}=q
   if(previousPins!==undefined)check(Array.isArray(previousPins)&&previousPins.length<=widgetLimit&&
    new Set(previousPins).size===previousPins.length&&previousPins.every(k=>widgets.includes(k)))
   const result=await rpc('settings',{session,settings,calendar,previousPins})
   if(calendar!==undefined)clearCalendars()
   return Response.json(result)
  }
  if(action==='cutout'||action==='publish'){
   await rpc('identity',{session})
   // Read first: a phone that loses its signal must not hold the slot of the other person.
   const q=await json(req,11200000)
   return processUpload(req.signal,async()=>{
    if(action==='cutout')return media(await uploadedSticker(q.sticker,true),'image/webp')
    const {request,kind,title}=q
    check(typeof request==='string'&&/^[a-zA-Z0-9-]{20,64}$/.test(request))
    check((kind==='post'||kind==='motif')&&typeof title==='string'&&title.trim().length>0&&title.length<=72)
    const phase=integer(q.phase,4),due=date(q.due)
    let source='',data='',sticker
    if(q.sticker!==undefined){
     check(kind==='motif'&&q.data===undefined&&q.source===undefined&&due===0&&phase===4)
     const image=await uploadedSticker(q.sticker)
     sticker=image.toString('base64')
     data=Buffer.from(await imagePack(image)).toString('base64')
    }else if(q.source){
     check(phase===4&&kind==='post'&&!q.data&&typeof q.source==='string'&&(cardId.test(q.source)||isBuiltIn(q.source)))
     if(isBuiltIn(q.source))data=Buffer.from(await assetPack(q.source)).toString('base64')
     else source=q.source
    }else data=upload(q.data)
    let category
    if(kind==='motif'){
     const label=q.category===undefined?fallbackCategory:q.category
     check(typeof label==='string'&&label.length<=36&&!/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(label),'Ungültige Kategorie.')
     category=label.normalize('NFC').trim().replace(/\s+/g,' ')
     check(!!category&&categoryKey(category)!=='alle','Bitte einen anderen Kategorienamen wählen.')
    }
    const body={request,kind,title:title.trim(),phase,due,source,data,category,sticker}
    return Response.json(await rpc('publish',{session,...body,fingerprint:sha(JSON.stringify(body))}))
   })
  }
  if(action==='delete'||action==='reschedule'){
   await rpc('identity',{session})
   const q=await json(req,action==='delete'?1024:570000)
   check(typeof q.id==='string'&&cardId.test(q.id)&&typeof q.future==='boolean')
   check(!includedUploads.has(q.id),'Dieser Sticker gehört zum Standardkatalog.')
   const version=integer(q.version)
   const update=action==='reschedule'?{due:date(q.due),data:q.data===undefined?undefined:upload(q.data)}:{}
   return Response.json(await rpc(action,{session,id:q.id,version,future:q.future,...update}))
  }
 }
 throw new Problem(404,'Nicht gefunden.')
}
export async function handle(req:Request,parts:string[]){
 try{
  const response=await route(req,parts)
  // The app polls JSON, so proxies may compress it. Pictures and everything for the frames arrive untouched.
  const compress=parts[0]!=='device'&&response.headers.get('Content-Type')?.includes('json')
  response.headers.set('Cache-Control','private, no-store'+(compress?'':', no-transform'))
  return response
 }catch(error){
  const known=error instanceof Problem
  if(!known){
   // Messages can contain private links or content. Route, type and code are enough to find the cause.
   const {name='error',code='',cause}=(error||{}) as {name?:string;code?:string;cause?:{code?:string}}
   console.error('ink4fun request failed',req.method,/^[a-z-]{1,20}$/.test(parts[0])?parts[0]:'?',name,cause?.code||code)
  }
  const headers=new Headers({'Cache-Control':'no-store'})
  if(known&&error.retryAfter)headers.set('Retry-After',String(error.retryAfter))
  return Response.json({error:known?error.message:'Vorübergehend nicht erreichbar. Bitte erneut versuchen.'},{status:known?error.status:503,headers})
 }
}
