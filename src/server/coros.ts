import * as oidc from 'openid-client'
import {recipient} from '../lib/model.ts'
import {cached,clearSport,readBytes,rejected} from './feed.ts'
import {appOrigin,check,lockCalendar,Problem,rpc,sha,unlockCalendar} from './security.ts'
import type {Activity,Daily,Mode,Sport} from './sport.ts'

const issuer='https://mcpeu.coros.com',resource=issuer+'/mcp',scope='mcp.tools offline_access'
const redirect=()=>appOrigin()+'/api/coros-callback'
const binding='coros:'+recipient
type Client={client_id:string;client_secret?:string}
type Grant=Client&{access_token:string;refresh_token?:string;expires:number;renew?:number}
function client({client_id,client_secret}:Client,timeout=4){
 const c=new oidc.Configuration({issuer,authorization_endpoint:issuer+'/oauth2/authorize',token_endpoint:issuer+'/oauth2/token'},
  client_id,client_secret,client_secret?oidc.ClientSecretPost(client_secret):oidc.None())
 c.timeout=timeout
 return c
}
function grant(c:Client,tokens:oidc.TokenEndpointResponse,previous?:string):Grant{
 const {access_token,refresh_token,expires_in}=tokens
 check(!!access_token&&tokens.token_type.toLowerCase()==='bearer')
 const now=Date.now(),lifetime=(expires_in??3600)*1000
 return {client_id:c.client_id,client_secret:c.client_secret,access_token,refresh_token:refresh_token||previous,
  expires:now+lifetime,renew:now+lifetime*.9}
}
const flowCookie=(v:string)=>'coros-flow='+encodeURIComponent(v)+'; Path=/api/coros-callback; HttpOnly; SameSite=Lax; Max-Age='+
 (v?600:0)+(appOrigin().startsWith('https:')?'; Secure':'')
// The installed app has no back button, so every result needs a way home.
const page=(text:string,status=200,headers={})=>new Response('<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width">'+
 '<title>COROS · ink4fun</title><body style="font:18px/1.5 sans-serif;max-width:32em;margin:3em auto;padding:0 1.2em"><p>'+text+'</p><p><a href="/">Zurück zu ink4fun</a></p></html>',
 {status,headers:{...headers,'Referrer-Policy':'no-referrer','Content-Type':'text/html; charset=utf-8'}})
export async function corosAuth(req:Request,session:string,callback:boolean){
 const ctx='coros-flow:'+session
 if(!callback){
  check(req.headers.get('sec-fetch-site')==='same-origin')
  // COROS returns to the main address, where neither the flow cookie nor this session exists.
  if('https://'+req.headers.get('host')===process.env.LOVE_PREVIOUS_ORIGIN)return page(
   'COROS lässt sich nur über <a href="'+appOrigin()+'">'+appOrigin()+'</a> verbinden. Öffne diese Adresse, melde dich an und starte die Freigabe dort. Die Verbindung gilt danach auch hier.',400)
  const response=await fetch(issuer+'/connect/register',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
   headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'ink4fun display',redirect_uris:[redirect()],scope,
    grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'})}).catch(()=>undefined)
  if(!response?.ok)return page('COROS ist gerade nicht erreichbar. Versuche es später erneut.',503)
  const {client_id,client_secret}=JSON.parse((await readBytes(response,16384)).toString())
  check(typeof client_id==='string'&&client_id&&(!client_secret||typeof client_secret==='string'))
  const verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState()
  const url=oidc.buildAuthorizationUrl(client({client_id,client_secret}),{redirect_uri:redirect(),scope,state,resource,
   code_challenge_method:'S256',code_challenge:await oidc.calculatePKCECodeChallenge(verifier)})
  const flow=lockCalendar(JSON.stringify({client_id,client_secret,verifier,state,expires:Date.now()+600000}),ctx)
  return new Response(null,{status:303,headers:{Location:url.href,'Set-Cookie':flowCookie(flow)}})
 }
 const headers={'Set-Cookie':flowCookie('')}
 try{
  const cookie=req.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith('coros-flow='))
  const flow=JSON.parse(unlockCalendar(decodeURIComponent(cookie?.slice(11)||''),ctx))
  check(flow.expires>Date.now())
  const url=new URL(redirect());url.search=new URL(req.url).search
  const tokens=await oidc.authorizationCodeGrant(client(flow),url,{expectedState:flow.state,pkceCodeVerifier:flow.verifier},{resource})
  const sport=lockCalendar(JSON.stringify(grant(flow,tokens)),binding)
  await rpc('sport',{session,sport})
  clearSport('coros')
  return page('COROS ist verbunden. Schalte in ink4fun das COROS-Widget ein und speichere deine Auswahl.',200,headers)
 }catch{
  return page('Keine Verbindung zu COROS. Starte die Freigabe in ink4fun erneut.',400,headers)
 }
}
// Redeeming uses up the stored refresh token. Until its successor is saved, only this copy can continue the grant.
let unsaved:{id:string;grant:Grant}|undefined
const due=(g:Grant)=>Math.min(g.renew??Infinity,g.expires-60000)<=Date.now()
async function access(g:Grant,previous:string,refused:boolean){
 if(!due(g)&&!refused)return g.access_token
 const id=sha(previous)
 // Preview and display can arrive together. Redeem a rotating refresh token only once.
 const renewal=cached('coros:refresh:'+id,Date.now(),1,1,async()=>{
  let next=unsaved?.id===id?unsaved.grant:g
  if(next===g||due(next)){
   const refresh=next.refresh_token
   try{
    if(!refresh)throw new Problem(401,'COROS')
    // Giving up early would lose the successor of a token that COROS has already replaced.
    next=grant(next,await oidc.refreshTokenGrant(client(next,30),refresh,{resource}),refresh)
   }catch(e){
    if(!refresh||e instanceof oidc.ResponseBodyError&&e.error==='invalid_grant')rejected.add('coros')
    throw e
   }
   unsaved={id,grant:next}
  }
  await rpc('refreshSport',{user:recipient,previous,sport:lockCalendar(JSON.stringify(next),binding)})
  unsaved=undefined
  return next.access_token
 })
 // The last tenth of the lifetime leaves days for a renewal in the background.
 return !refused&&g.expires>Date.now()+60000?g.access_token:renewal
}

type Result={content?:{type:string;text?:string}[];isError?:boolean;protocolVersion?:string}
async function rpcReply(response:Response,id:number){
 if(!response.headers.get('Content-Type')?.includes('text/event-stream'))return JSON.parse((await readBytes(response,300000)).toString())
 // An event stream may stay open after the matching reply.
 const reader=response.body!.getReader(),decoder=new TextDecoder()
 let buffer='',size=0
 try{
  while(true){
   const {done,value}=await reader.read()
   check((size+=value?.length||0)<=300000)
   buffer+=decoder.decode(value,{stream:!done})
   const events=buffer.split(/\r?\n\r?\n/)
   if(!done)buffer=events.pop()!
   for(const event of events){
    const raw=event.split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5)).join('\n')
    if(!raw.trim())continue
    const reply=JSON.parse(raw)
    if(reply.id===id)return reply
   }
   if(done)return
  }
 }finally{await reader.cancel()}
}
async function tools(token:string){
 const headers=new Headers({Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json, text/event-stream'})
 const signal=AbortSignal.timeout(6500)
 let id=0
 async function send(method:string,params:object):Promise<Result>{
  const notice=method==='notifications/initialized',requestId=notice?undefined:++id
  const response=await fetch(resource,{method:'POST',redirect:'error',cache:'no-store',signal,headers,
   body:JSON.stringify({jsonrpc:'2.0',id:requestId,method,params})})
  if(response.status===401)throw new Problem(401,'COROS')
  check(response.ok)
  if(requestId===undefined){await response.body?.cancel();return {}}
  const sessionId=response.headers.get('mcp-session-id')
  if(sessionId)headers.set('Mcp-Session-Id',sessionId)
  const reply=await rpcReply(response,requestId)
  check(reply?.id===requestId&&reply.result&&!reply.result.isError)
  return reply.result
 }
 const init=await send('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'ink4fun',version:'1.0'}})
 check(typeof init.protocolVersion==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(init.protocolVersion))
 headers.set('MCP-Protocol-Version',init.protocolVersion)
 await send('notifications/initialized',{})
 return async(name:'querySportRecords'|'queryDailyHealthData',args:object)=>{
  const result=await send('tools/call',{name,arguments:args})
  return result.content?.filter(p=>p.type==='text'&&typeof p.text==='string').map(p=>p.text).join('\n')||''
 }
}
function seconds(value:string,sleep=false){
 const match=value.match(/^(\d{1,3}):([0-5]\d)(?::([0-5]\d))?(?![:\d])/)
 if(match)return match[3]||sleep?Number(match[1])*3600+Number(match[2])*60+Number(match[3]||0):Number(match[1])*60+Number(match[2])
 const h=value.match(/(\d{1,3}(?:[.,]\d+)?)\s*h/i),m=value.match(/(\d+)\s*m/i)
 if(h||m)return Number(h?.[1].replace(',','.')||0)*3600+Number(m?.[1]||0)*60
}
function activity(list:string):Activity|undefined{
 const rows=list.split(/^(?=[ \t]*\d+[.)]\s)/m).flatMap(text=>{
  const row=text.match(/^\s*\d+[.)]\s+([^|\n]{1,70}?)\s+[—–|-]\s+(\d{4}-\d\d-\d\d)/)
  return row?[{text,sport:row[1],date:row[2]}]:[]
 })
 // COROS does not document the order. In an ascending list the last entry of a day is the newest.
 if(rows.length&&rows[0].date<rows.at(-1)!.date)rows.reverse()
 const latest=rows.sort((a,b)=>b.date.localeCompare(a.date))[0]
 if(!latest)return
 const {text,sport,date}=latest
 const km=text.match(/Distance:\s*([\d.,]+)\s*km/i)
 const time=text.match(/(?:Duration|Workout Time):\s*([^|\n]+)/i)
 return {sport,date,distance:km?Number(km[1].replace(',','.'))*1000:undefined,duration:time&&seconds(time[1])||undefined}
}
function daily(text:string,day:string):Daily|undefined{
 const date=text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0]
 if(!text||date&&date!==day)return
 // Labels count only as a whole, so that a step goal or a sleep stage never passes for the total.
 const field=(label:string)=>text.match(new RegExp('(?:^|[|;])[\\s*•-]*(?:'+label+')\\s*[:=]\\s*([^|;\\n]+)','im'))?.[1]
 const steps=field('(?:Total |Daily )?Steps')?.match(/^\d[\d,]*/)?.[0]
 const resting=field('Resting (?:Heart Rate|HR)')?.match(/^\d+/)?.[0]
 const sleep=field('(?:Total |Main )?Sleep(?: Time| Duration| \\(asleep\\))?')??field('Daily Sleep')
 return {date:day,steps:steps?Number(steps.replaceAll(',','')):undefined,resting:resting?Number(resting):undefined,
  sleep:sleep?seconds(sleep,true):undefined}
}
export async function corosData(secret:string,encrypted:string,day:string,mode:Mode,now:number):Promise<Sport>{
 const g:Grant=JSON.parse(secret)
 type Query=Awaited<ReturnType<typeof tools>>
 async function connect(refused=false):Promise<Query>{
  const token=await access(g,encrypted,refused)
  check(token)
  try{
   const query=await tools(token)
   rejected.delete('coros')
   return query
  }catch(e){
   if(!(e instanceof Problem&&e.status===401))throw e
   if(!refused)return connect(true)
   rejected.add('coros')
   throw e
  }
 }
 let session:Promise<Query>|undefined
 const query:Query=async(name,args)=>{
  try{return await (await (session??=connect()))(name,args)}catch(e){
   // A refused grant is an answer. Only outages are worth a retry every minute.
   if(rejected.has('coros'))return ''
   throw e
  }
 }
 // The client stays the same when the tokens rotate. A new connection clears the cache.
 const id=':'+day+':'+sha(g.client_id)
 const endDate=day.replaceAll('-','')
 async function latest(days:number){
  const startDate=new Date(Date.parse(day)-days*86400000).toISOString().slice(0,10).replaceAll('-','')
  return activity(await query('querySportRecords',{startDate,endDate,limit:50}))
 }
 // COROS asks for at least an hour between two polls. Both parts keep their last answer through a short outage.
 const [a,d]=await Promise.all([
  mode==='daily'?undefined:cached('coros:activity'+id,now,60,180,async()=>await latest(30)??latest(365)),
  mode==='activity'?undefined:cached('coros:daily'+id,now,60,180,async()=>daily(await query('queryDailyHealthData',{startDate:endDate,endDate,metrics:'all'}),day))
 ])
 return {activity:a,daily:d}
}
