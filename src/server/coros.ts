import * as oidc from 'openid-client'
import {recipient} from '../lib/model.ts'
import {cached,clearSport,readBytes} from './feed.ts'
import {appOrigin,check,lockCalendar,rpc,sha,unlockCalendar} from './security.ts'
import type {Activity,Daily,Mode,Sport} from './sport.ts'

const issuer='https://mcpeu.coros.com',resource=issuer+'/mcp',scope='mcp.tools offline_access'
const redirect=()=>appOrigin()+'/api/coros-callback'
const binding='coros:'+recipient
type Client={client_id:string;client_secret?:string}
type Grant=Client&{access_token:string;refresh_token?:string;expires:number}
function client({client_id,client_secret}:Client){
 const c=new oidc.Configuration({issuer,authorization_endpoint:issuer+'/oauth2/authorize',token_endpoint:issuer+'/oauth2/token'},
  client_id,client_secret,client_secret?oidc.ClientSecretPost(client_secret):oidc.None())
 c.timeout=4
 return c
}
function grant(c:Client,tokens:oidc.TokenEndpointResponse,previous?:string):Grant{
 const {access_token,refresh_token,expires_in}=tokens
 check(!!access_token&&tokens.token_type.toLowerCase()==='bearer')
 return {client_id:c.client_id,client_secret:c.client_secret,access_token,refresh_token:refresh_token||previous,
  expires:Date.now()+(expires_in??3600)*1000}
}
const flowCookie=(v:string)=>'coros-flow='+encodeURIComponent(v)+'; Path=/api/coros-callback; HttpOnly; SameSite=Lax; Max-Age='+
 (v?600:0)+(appOrigin().startsWith('https:')?'; Secure':'')
export async function corosAuth(req:Request,session:string,callback:boolean){
 const ctx='coros-flow:'+session
 if(!callback){
  check(req.headers.get('sec-fetch-site')==='same-origin')
  const response=await fetch(issuer+'/connect/register',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
   headers:{'Content-Type':'application/json'},body:JSON.stringify({client_name:'ink4fun',redirect_uris:[redirect()],scope,
    grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'client_secret_post'})})
  const {client_id,client_secret}=JSON.parse((await readBytes(response,16384)).toString())
  check(typeof client_id==='string'&&client_id&&(!client_secret||typeof client_secret==='string'))
  const verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState()
  const url=oidc.buildAuthorizationUrl(client({client_id,client_secret}),{redirect_uri:redirect(),scope,state,resource,
   code_challenge_method:'S256',code_challenge:await oidc.calculatePKCECodeChallenge(verifier)})
  const flow=lockCalendar(JSON.stringify({client_id,client_secret,verifier,state,expires:Date.now()+600000}),ctx)
  return new Response(null,{status:303,headers:{Location:url.href,'Set-Cookie':flowCookie(flow)}})
 }
 const headers={'Set-Cookie':flowCookie(''),'Referrer-Policy':'no-referrer','Content-Type':'text/plain; charset=utf-8'}
 try{
  const cookie=req.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith('coros-flow='))
  const flow=JSON.parse(unlockCalendar(decodeURIComponent(cookie?.slice(11)||''),ctx))
  check(flow.expires>Date.now())
  const url=new URL(redirect());url.search=new URL(req.url).search
  const tokens=await oidc.authorizationCodeGrant(client(flow),url,{expectedState:flow.state,pkceCodeVerifier:flow.verifier},{resource})
  const sport=lockCalendar(JSON.stringify(grant(flow,tokens)),binding)
  await rpc('sport',{session,sport})
  clearSport('coros')
  return new Response('COROS ist verbunden. Schliesse diesen Tab und speichere deine Widget-Auswahl in ink4fun.',{headers})
 }catch{
  return new Response('Keine Verbindung zu COROS. Schliesse diesen Tab und starte die Freigabe in ink4fun erneut.',{status:400,headers})
 }
}
async function access(secret:string,previous:string){
 const g:Grant=JSON.parse(secret)
 if(g.expires>Date.now()+60000)return g.access_token
 if(!g.refresh_token)return
 const refresh=g.refresh_token
 // Preview and display can arrive together. Redeem a rotating refresh token only once.
 return cached('coros:refresh:'+sha(previous),Date.now(),1,1,async()=>{
  const tokens=await oidc.refreshTokenGrant(client(g),refresh,{resource})
  const next=grant(g,tokens,refresh)
  await rpc('refreshSport',{user:recipient,previous,sport:lockCalendar(JSON.stringify(next),binding)})
  return next.access_token
 })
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
 const h=value.match(/(\d{1,3})\s*h/i),m=value.match(/(\d+)\s*m/i)
 if(h||m)return Number(h?.[1]||0)*3600+Number(m?.[1]||0)*60
}
function activity(text:string):Activity|undefined{
 const row=text.match(/^\s*1[.)]\s+([^|\n]{1,70}?)\s+[—–|-]\s+(\d{4}-\d\d-\d\d)/m)
 if(!row)return
 const sport=row[1].replace(/^Sport\(\d+\)$/,'Training')
 const km=text.match(/Distance:\s*([\d.,]+)\s*km/i)
 const time=text.match(/(?:Duration|Workout Time):\s*([^|\n]+)/i)
 return {sport,date:row[2],distance:km?Number(km[1].replace(',','.'))*1000:undefined,duration:time&&seconds(time[1])||undefined}
}
function daily(text:string,day:string):Daily|undefined{
 const date=text.match(/\b\d{4}-\d\d-\d\d\b/)?.[0]
 if(!text||date&&date!==day)return
 const steps=text.match(/\b(?:Total )?Steps\s*[:=]\s*([\d,]+)/i)
 const resting=text.match(/\bResting (?:Heart Rate|HR)\s*[:=]\s*(\d+)/i)
 const sleep=text.match(/\b(?:Main )?Sleep(?: Time| Duration| \(asleep\))?\s*[:=]\s*([^|\n]+)/i)
 return {date:day,steps:steps?Number(steps[1].replaceAll(',','')):undefined,resting:resting?Number(resting[1]):undefined,
  sleep:sleep?seconds(sleep[1],true):undefined}
}
export async function corosData(secret:string,encrypted:string,day:string,mode:Mode):Promise<Sport>{
 const token=await access(secret,encrypted)
 if(!token)return {}
 const query=await tools(token)
 const endDate=day.replaceAll('-','')
 const startDate=new Date(Date.parse(day)-365*86400000).toISOString().slice(0,10).replaceAll('-','')
 const [a,d]=await Promise.all([
  mode==='daily'?undefined:query('querySportRecords',{startDate,endDate,limit:1}).then(activity).catch(()=>undefined),
  mode==='activity'?undefined:query('queryDailyHealthData',{startDate:endDate,endDate,metrics:'all'}).then(text=>daily(text,day)).catch(()=>undefined)
 ])
 return {activity:a,daily:d}
}
