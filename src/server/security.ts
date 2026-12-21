import {readFileSync} from 'node:fs'
import path from 'node:path'
import {createHash, createHmac, scrypt, timingSafeEqual, randomBytes, createCipheriv,createDecipheriv} from 'node:crypto'
import {sender,recipient,isPerson,defaults,widgets,symbols,cantons,widgetLimit,validDay,validFuel,type Person,type Settings,type Widget} from '../lib/model.ts'
import type {PocketID} from './pocketid.ts'
type UserConfig={salt:string;password:string;device:string}
type ServerConfig={internal:string;proofKey:string;calendarKey:string;sharedCalendar?:string;users:Record<Person,UserConfig>;pocketId?:PocketID}
let secrets:ServerConfig|undefined
export function config(){
 if(!secrets)secrets=JSON.parse(readFileSync(path.join(process.env.LOVE_DIR||'.private','server.json'),'utf8'))
 if(!secrets||!secrets.internal||secrets.internal.length!==64)throw new Error('Serverkonfiguration fehlt')
 return secrets
}
export const appOrigin=()=>process.env.LOVE_ORIGIN || 'http://127.0.0.1:3240'
export class Problem extends Error{
 status:number
 retryAfter?:number
 constructor(status:number,message:string,retryAfter?:number){super(message);this.status=status;this.retryAfter=retryAfter}
}
export function check(condition:unknown,reason='Ungültige Anfrage.'):asserts condition {
 if(!condition)throw new Problem(400,reason)
}
export const sha=(data:Uint8Array|string)=>createHash('sha256').update(data).digest('hex')
export const fresh=()=>randomBytes(32).toString('hex')
function equal(a:string,b:string){
 const x=Buffer.from(a),y=Buffer.from(b)
 return x.length===y.length&&timingSafeEqual(x,y)
}
export const frameProof=(me:Person,id:string,hash:string)=>createHmac('sha256',config().proofKey).update([me,id,hash].join('/')).digest('hex')
export function assertProof(me:Person,id:string,hash:string,proof:string){
 if(!equal(proof,frameProof(me,id,hash)))throw new Problem(403,'Unbekannte Bildquittung.')
}
export function deviceUser(req:Request):Person{
 const token=req.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
 if(token){
  const hash=sha(token)
  for(const person of [recipient,sender])if(equal(hash,config().users[person].device))return person
 }
 throw new Problem(401,'Ungültiger Geräteschlüssel.')
}
export function verifyOrigin(req:Request){
 const origin=req.headers.get('origin'),primary=appOrigin(),previous=process.env.LOVE_PREVIOUS_ORIGIN
 // Installed apps retain their original host. Neither host may post to the other one.
 const valid=previous
  ? (origin===primary||origin===previous)&&origin==='https://'+req.headers.get('host')
  : origin===primary||primary==='http://127.0.0.1:3240'&&origin==='http://localhost:3240'
 if(!valid||req.headers.get('sec-fetch-site')==='cross-site')throw new Problem(403,'Bitte die App direkt öffnen.')
}
export async function rpc<T=unknown>(action:string,body:Record<string,unknown>):Promise<T>{
 const res=await fetch((process.env.PB_ORIGIN||'http://127.0.0.1:8240')+'/api/eink/internal',{
  method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{'Content-Type':'application/json','X-Love-Internal':config().internal},
  body:JSON.stringify({...body,action})
 })
 const data=await res.json()
 if(!res.ok)throw new Problem(res.status,data.error||'Der Speicher ist gerade nicht erreichbar.')
 return data as T
}
// Both hostnames serve the same two accounts. Reserve capacity for the other person
// and admit at most one password calculation per account, regardless of client IP.
type Attempt={user:Person;at:number;result:'pending'|'failed'|'ok'}
let attempts:Attempt[]=[]
function startAttempt(user:Person){
 const now=Date.now()
 attempts=attempts.filter(a=>a.result==='pending'||a.at>now-60000)
 const mine=attempts.filter(a=>a.user===user)
 if(mine.some(a=>a.result==='pending'))throw new Problem(429,'Die Anmeldung läuft bereits.',1)
 const failed=mine.filter(a=>a.result==='failed')
 // Five failures per account. Keep the previous total CPU budget of twelve
 // derivations per minute, with up to ten (including successes) for one person.
 const reset=(list:Attempt[],limit:number)=>list.length>=limit?list[0].at+60000:0
 const blockedUntil=Math.max(reset(failed,5),reset(mine,10),reset(attempts,12))
 if(blockedUntil>now){
  const seconds=Math.ceil((blockedUntil-now)/1000)
  throw new Problem(429,'Bitte in '+seconds+' '+(seconds===1?'Sekunde':'Sekunden')+' erneut anmelden.',seconds)
 }
 const attempt:Attempt={user,at:now,result:'pending'}
 attempts.push(attempt)
 return attempt
}
export async function authenticate(user:unknown,password:unknown){
 if(config().pocketId)throw new Problem(403,'Bitte mit Pocket ID anmelden.')
 check(isPerson(user)&&typeof password==='string'&&password.length<=256)
 const credentials=config().users[user]
 const attempt=startAttempt(user)
 try{
  const hash=await new Promise<Buffer>((resolve,reject)=>scrypt(password,credentials.salt,32,{N:65536,maxmem:96<<20},(err,key)=>err?reject(err):resolve(key)))
  attempt.result=equal(credentials.password,hash.toString('hex'))?'ok':'failed'
 }finally{
  if(attempt.result==='pending')attempts.splice(attempts.indexOf(attempt),1)
 }
 if(attempt.result==='failed')throw new Problem(401,'Name oder Passwort stimmt nicht.')
 return createSession(user)
}
export async function createSession(user:Person){
 const token=fresh()
 await rpc('login',{user,session:sha(token)})
 return token
}
export function lockCalendar(value:string){
 if(!value)return ''
 const iv=randomBytes(12)
 const enc=createCipheriv('aes-256-gcm',Buffer.from(config().calendarKey,'hex'),iv)
 const out=Buffer.concat([enc.update(value,'utf8'),enc.final()])
 return Buffer.concat([iv,enc.getAuthTag(),out]).toString('base64')
}
export function unlockCalendar(value:string){
 if(!value)return ''
 const all=Buffer.from(value,'base64')
 const dec=createDecipheriv('aes-256-gcm',Buffer.from(config().calendarKey,'hex'),all.subarray(0,12))
 dec.setAuthTag(all.subarray(12,28))
 return Buffer.concat([dec.update(all.subarray(28)),dec.final()]).toString()
}
export function settingsOf(input:unknown):Settings{
 check(!!input&&typeof input==='object'&&!Array.isArray(input))
 const s={...defaults,...input} as Settings&{wiki?:boolean;when?:Partial<Record<Widget,string>>;rotate?:Widget[]}
 // Keep the relative order of existing displays when retiring a widget.
 const retired=(k:string)=>k==='waste'||k==='warnings'
 if(Array.isArray(s.order))s.order=s.order.filter(k=>!retired(k))
 if(typeof s.wiki==='boolean'&&Array.isArray(s.order)&&s.order.length===4&&s.order.some((k:string)=>k==='wiki')){
  Object.assign(s,{peak:s.wiki,departures:false,region:'',station:'',stationId:'',
   order:[...s.order.map((k:string)=>k==='wiki'?'peak':k),'departures']})
 }
 if(Array.isArray(s.order)&&s.order.length===5&&!s.order.includes('snow')&&s.snow!==true){
  Object.assign(s,{snow:false,snowId:'',snowStation:'',order:[...s.order,'snow']})
 }
 if(Array.isArray(s.order)&&s.order.length===6&&widgets.slice(0,6).every(k=>s.order.includes(k))&&widgets.slice(6).every(k=>!s[k])){
  s.order=[...s.order,...widgets.slice(6)]
 }
 if(Array.isArray(s.order)&&s.order.length===widgets.length-1&&!s.order.includes('climate')&&!s.climate){
  s.order=[...s.order,'climate']
 }
 check(['full','bottom','both','right'].includes(s.layout))
 check(s.calendarSource==='personal'||s.calendarSource==='shared')
 check([...widgets.map(k=>s[k]),s.busy,s.smart,s.climateCoach].every(v=>typeof v==='boolean'))
 check(Number.isFinite(s.latitude)&&Math.abs(s.latitude)<=90&&Number.isFinite(s.longitude)&&Math.abs(s.longitude)<=180)
 check(typeof s.location==='string'&&s.location.length<=60&&!!s.location.trim())
 check(typeof s.region==='string'&&s.region.length<=90&&typeof s.station==='string'&&s.station.length<=100)
 check(typeof s.stationId==='string'&&(!s.stationId||/^\d{6,9}$/.test(s.stationId)))
 check(!s.departures||s.layout==='full'||(s.stationId&&s.station.trim()),'Bitte eine Haltestelle auswählen.')
 check(typeof s.snowStation==='string'&&s.snowStation.length<=120&&typeof s.snowId==='string'&&(!s.snowId||/^[A-Z0-9]{3,8}$/.test(s.snowId)))
 check(!s.snow||s.layout==='full'||(s.snowId&&s.snowStation.trim()),'Bitte eine SLF-Messstation auswählen.')
 check(Array.isArray(s.order)&&s.order.length===widgets.length&&widgets.every(k=>s.order.includes(k)))
 if(!Object.hasOwn(input,'pinned')&&s.agenda)s.pinned=['agenda']
 check(Array.isArray(s.pinned)&&s.pinned.length<=widgetLimit&&new Set(s.pinned).size===s.pinned.length&&s.pinned.every(k=>widgets.includes(k)))
 s.pinned=s.pinned.filter(k=>s[k])
 // Read the old scheduling rules, but store only the current preferences.
 const {when={},rotate=[]}=s
 check(when&&typeof when==='object'&&!Array.isArray(when)&&Object.entries(when).every(([k,r])=>
  (widgets.includes(k as Widget)||retired(k))&&['always','winter','summer','week','morning','weekend','evening','month','eve','data'].includes(r)&&
  (r!=='month'||k==='countdown')&&(r!=='eve'||k==='waste')))
 check(Array.isArray(rotate)&&rotate.length===new Set(rotate).size&&rotate.every(k=>widgets.includes(k)||retired(k)))
 if(!Object.hasOwn(input,'smart')){
  const chosen=s.order.filter(k=>s[k])
  s.smart=chosen.length>widgetLimit||chosen.some(k=>rotate.includes(k)||!!when[k]&&when[k]!=='always')
 }
 check(typeof s.event==='string'&&s.event.length<=48&&(s.eventDate===''||validDay(s.eventDate)&&s.eventDate.startsWith('20')))
 check(!s.countdown||s.layout==='full'||(s.event.trim()&&s.eventDate),'Bitte einen Namen und ein Datum wählen.')
 check(typeof s.symbol==='string'&&Object.hasOwn(symbols,s.symbol)&&['otter','duck','both'].includes(s.pet))
 check(typeof s.compare==='boolean'&&validFuel(s),'Bitte Strecke, Verbrauch und Tankmenge prüfen.')
 check(['ch','canton','town'].includes(s.level)&&cantons.includes(s.canton))
 check(typeof s.skiId==='string'&&(!s.skiId||/^[a-z0-9-]{1,85}-\d{1,5}$/.test(s.skiId))&&typeof s.resort==='string'&&s.resort.length<=90)
 check(!s.ski||s.layout==='full'||(s.skiId&&s.resort.trim()),'Bitte ein Skigebiet auswählen.')
 for(const [id,label,required] of [[s.townId,s.town,s.votes&&s.level==='town'],[s.waterId,s.waterStation,s.water],[s.avalancheId,s.avalancheRegion,s.avalanche]] as const){
  check(typeof id==='string'&&(!id||/^\d{1,6}$/.test(id))&&typeof label==='string'&&label.length<=90)
  check(!required||s.layout==='full'||(id&&label.trim()),'Bitte einen Eintrag aus der Suche auswählen.')
 }
 const normalized=Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k as keyof Settings]])) as unknown as Settings
 check(JSON.stringify(normalized).length<=2400,'Die Bezeichnungen sind zu lang. Bitte den Namen des Countdowns kürzen.')
 return normalized
}
export async function json(req:Request,max=8192):Promise<Record<string,unknown>>{
 check(req.headers.get('content-type')?.split(';')[0]==='application/json'&&req.body)
 check(Number(req.headers.get('content-length')||0)<=max)
 const reader=req.body.getReader()
 const chunks:Uint8Array[]=[];let len=0
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  len+=value.length
  if(len>max){await reader.cancel();throw new Problem(413,'Datei zu gross.')}
  chunks.push(value)
 }
 try{
  const obj=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  check(obj&&typeof obj==='object'&&!Array.isArray(obj))
  return obj
 }catch{throw new Problem(400,'Ungültige Daten.')}
}
