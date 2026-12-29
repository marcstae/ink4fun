import {readFileSync} from 'node:fs'
import path from 'node:path'
import {createHash, createHmac, scrypt, timingSafeEqual, randomBytes, createCipheriv,createDecipheriv} from 'node:crypto'
import {sender,recipient,isPerson,defaults,widgets,symbols,sportModes,cantons,widgetLimit,validDay,validFuel,required,incomplete,type Person,type Settings,type Widget} from '../lib/model.ts'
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
// A session ends as soon as the password or the Pocket ID account behind it changes.
function sessionKeys(){
 const {users,pocketId}=config()
 return Object.fromEntries([sender,recipient].map(who=>[who,sha(pocketId?'pocket-id/'+pocketId.issuer+'/'+pocketId.subjects?.[who]:users[who].password)]))
}
export const browserProof=(user:Person)=>createHmac('sha256',config().proofKey).update(['browser',user,config().users[user].password].join('/')).digest('hex')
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
  body:JSON.stringify({...body,keys:body.session?sessionKeys():undefined,action})
 })
 const data=await res.json()
 if(!res.ok)throw new Problem(res.status,data.error||'Der Speicher ist gerade nicht erreichbar.')
 return data as T
}
// Both hostnames serve the same two accounts. Reserve capacity for the other person
// and admit at most one password calculation per account, regardless of client IP.
// A browser that signed in before has its own budget, so that strangers cannot lock it out.
type Attempt={user:Person;known:boolean;at:number;result:'pending'|'failed'|'ok'}
let attempts:Attempt[]=[]
function startAttempt(user:Person,known:boolean){
 const now=Date.now()
 attempts=attempts.filter(a=>a.result==='pending'||a.at>now-60000)
 const pool=attempts.filter(a=>a.known===known),mine=pool.filter(a=>a.user===user)
 if(mine.some(a=>a.result==='pending'))throw new Problem(429,'Die Anmeldung läuft bereits.',1)
 const failed=mine.filter(a=>a.result==='failed')
 // Five failures per account. Keep the previous total CPU budget of twelve
 // derivations per minute, with up to ten (including successes) for one person.
 const reset=(list:Attempt[],limit:number)=>list.length>=limit?list[0].at+60000:0
 const blockedUntil=Math.max(reset(failed,5),reset(mine,10),reset(pool,12))
 if(blockedUntil>now){
  const seconds=Math.ceil((blockedUntil-now)/1000)
  throw new Problem(429,'Bitte in '+seconds+' '+(seconds===1?'Sekunde':'Sekunden')+' erneut anmelden.',seconds)
 }
 const attempt:Attempt={user,known,at:now,result:'pending'}
 attempts.push(attempt)
 return attempt
}
export async function authenticate(user:unknown,password:unknown,proof=''){
 if(config().pocketId)throw new Problem(403,'Bitte mit Pocket ID anmelden.')
 check(isPerson(user)&&typeof password==='string'&&password.length<=256)
 const credentials=config().users[user]
 const attempt=startAttempt(user,equal(proof,browserProof(user)))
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
export function lockCalendar(value:string,context=''){
 if(!value)return ''
 const iv=randomBytes(12)
 const enc=createCipheriv('aes-256-gcm',Buffer.from(config().calendarKey,'hex'),iv)
 if(context)enc.setAAD(Buffer.from(context))
 const out=Buffer.concat([enc.update(value,'utf8'),enc.final()])
 return Buffer.concat([iv,enc.getAuthTag(),out]).toString('base64')
}
export function unlockCalendar(value:string,context=''){
 if(!value)return ''
 const all=Buffer.from(value,'base64')
 const dec=createDecipheriv('aes-256-gcm',Buffer.from(config().calendarKey,'hex'),all.subarray(0,12))
 if(context)dec.setAAD(Buffer.from(context))
 dec.setAuthTag(all.subarray(12,28))
 return Buffer.concat([dec.update(all.subarray(28)),dec.final()]).toString()
}
// Saved settings can come from an earlier or a later release. Keep the known widgets in their
// order and append the others, so that a new widget never locks out the app or a display.
export function storedSettings(input:unknown){
 const saved=input as Record<string,unknown>
 const known=(list:unknown)=>Array.isArray(list)?widgets.filter(k=>list.includes(k)).sort((a,b)=>list.indexOf(a)-list.indexOf(b)):[]
 // The mountain of the day replaced Wikipedia.
 const wiki=typeof saved.wiki==='boolean'
 const order=known(wiki&&Array.isArray(saved.order)?saved.order.map(k=>k==='wiki'?'peak':k):saved.order)
 return settingsOf({...saved,...wiki?{peak:saved.wiki,region:''}:{},order:[...order,...widgets.filter(k=>!order.includes(k))],
  ...saved.pinned?{pinned:known(saved.pinned)}:{}})
}
export function settingsOf(input:unknown):Settings{
 check(!!input&&typeof input==='object'&&!Array.isArray(input))
 const s={...defaults,...input} as Settings&{when?:Partial<Record<Widget,string>>;rotate?:Widget[]}
 const retired=(k:string)=>k==='waste'||k==='warnings'
 check(['full','bottom','both','right'].includes(s.layout))
 check(s.calendarSource==='personal'||s.calendarSource==='shared')
 check(typeof s.sportMode==='string'&&Object.hasOwn(sportModes,s.sportMode))
 check([...widgets.map(k=>s[k]),s.busy,s.smart,s.climateCoach].every(v=>typeof v==='boolean'))
 check(Number.isFinite(s.latitude)&&Math.abs(s.latitude)<=90&&Number.isFinite(s.longitude)&&Math.abs(s.longitude)<=180)
 check(typeof s.location==='string'&&s.location.length<=60&&!!s.location.trim())
 check(typeof s.region==='string'&&s.region.length<=90&&typeof s.station==='string'&&s.station.length<=100)
 check(typeof s.stationId==='string'&&(!s.stationId||/^\d{6,9}$/.test(s.stationId)))
 check(typeof s.snowStation==='string'&&s.snowStation.length<=120&&typeof s.snowId==='string'&&(!s.snowId||/^[A-Z0-9]{3,8}$/.test(s.snowId)))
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
 check(typeof s.symbol==='string'&&Object.hasOwn(symbols,s.symbol)&&['otter','duck','both'].includes(s.pet))
 check(typeof s.compare==='boolean'&&validFuel(s),'Bitte Strecke, Verbrauch und Tankmenge prüfen.')
 check(['ch','canton','town'].includes(s.level)&&cantons.includes(s.canton))
 check(typeof s.skiId==='string'&&(!s.skiId||/^[a-z0-9-]{1,85}-\d{1,5}$/.test(s.skiId))&&typeof s.resort==='string'&&s.resort.length<=90)
 for(const [id,label] of [[s.townId,s.town],[s.waterId,s.waterStation],[s.avalancheId,s.avalancheRegion]]){
  check(typeof id==='string'&&(!id||/^\d{1,6}$/.test(id))&&typeof label==='string'&&label.length<=90)
 }
 const key=incomplete(s)
 check(!key,key&&required[key]![1])
 const normalized=Object.fromEntries(Object.keys(defaults).map(k=>[k,s[k as keyof Settings]])) as unknown as Settings
 check(JSON.stringify(normalized).length<=2600,'Die Bezeichnungen sind zu lang. Bitte den Namen des Countdowns kürzen.')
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
