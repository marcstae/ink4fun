import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {defaults,sender,recipient} from '../src/lib/model.ts'
import {appOrigin,lockCalendar,unlockCalendar,settingsOf} from '../src/server/security.ts'
import {setSport,sportData} from '../src/server/sport.ts'
import {sportTile} from '../src/server/sport-tile.ts'
import {corosAuth} from '../src/server/coros.ts'
import {widgetPlan} from '../src/server/sources.ts'

const dir=mkdtempSync(join(tmpdir(),'ink4fun-sport-'))
process.env.LOVE_DIR=dir
after(()=>rmSync(dir,{recursive:true,force:true}))
writeFileSync(join(dir,'server.json'),JSON.stringify({internal:'0'.repeat(64),calendarKey:'1'.repeat(64)}))
const day='2026-12-28',now=Date.parse(day+'T12:00Z')
const garmin='https://personal.connectapi.garmin.com',coros='https://mcpeu.coros.com'

test('Garmin validates before replacing a key, isolates accounts and requests only the chosen fields',async t=>{
 const key='personal-test-key'
 const a={startTimeLocal:day+' 09:20:00',activityType:{typeKey:'trail_running'},distance:9201.4,duration:2809.7,elevationGain:221.2,averageHR:149.5}
 const daily={calendarDate:day,totalSteps:0,sleepingSeconds:25480,restingHeartRate:57,bodyBatteryMostRecentValue:81}
 let sealed,calls=[],good=true
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.endsWith('/api/eink/internal')){
   const {session,action,sport}=JSON.parse(init.body)
   assert.equal(session,'session');assert.equal(action,'sport')
   sealed=sport
   return Response.json({ok:true})
  }
  assert.equal(init.redirect,'error')
  assert.equal(init.cache,'no-store')
  calls.push(url)
  if(url===garmin+'/personalapitoken-service/personal-api/personal-api-key/token'){
   assert.equal(init.method,'POST')
   assert.equal(init.headers.Authorization,'ApiKey '+key)
   return new Response(good?'test.bearer.token':'invalid')
  }
  assert.equal(init.headers.Authorization,'Bearer test.bearer.token')
  if(url===garmin+'/activitylist-service/activities/search/activities?start=0&limit=1')return Response.json([a])
  assert.equal(url,garmin+'/usersummary-service/usersummary/daily?calendarDate='+day)
  return Response.json(daily)
 })
 await assert.rejects(setSport('session',recipient,key))
 for(const value of ['not a key','https://connect.garmin.com/app/settings/personalApiToken','a'.repeat(2049),null,{}])
  await assert.rejects(setSport('session',sender,value))
 assert.equal(calls.length,0)
 await setSport('session',sender,key)
 assert.ok(!sealed.includes(key))
 assert.equal(unlockCalendar(sealed,'garmin:'+sender),key)
 await assert.rejects(sportData(recipient,sealed,'auto',day))
 const read=mode=>sportData(sender,sealed,mode,day)
 const first=await read('auto')
 assert.deepEqual(first,{activity:{date:day,sport:'Trailrunning',duration:2810,distance:9201,pulse:150,ascent:221}})
 assert.equal(calls.length,3)
 a.startTimeLocal='2026-12-27 19:25:00'
 const today={date:day,steps:0,sleep:25480,resting:57,battery:81}
 assert.deepEqual(await read('auto'),{daily:today})
 assert.deepEqual((await read('both')).daily,today)
 assert.equal((await read('daily')).activity,undefined)
 assert.equal((await read('activity')).daily,undefined)
 assert.equal(calls.length,9)
 const plan=(who,settings={})=>widgetPlan({...defaults,layout:'both',garmin:true,...settings},'',now,true,{me:who,indoor:null,sport:sealed})
 assert.deepEqual((await plan(recipient)).settings.order,[])
 const [left,right]=await Promise.all([plan(sender),plan(sender)])
 assert.deepEqual(left.fields.garmin,{daily:today})
 assert.deepEqual(right,left)
 assert.equal(calls.length,11)
 a.startTimeLocal='2026-12-29 00:01:00'
 Object.assign(daily,{sleepingSeconds:-1,restingHeartRate:999,bodyBatteryMostRecentValue:'81'})
 assert.deepEqual(await read('auto'),{daily:{date:day,steps:0,sleep:undefined,resting:undefined,battery:undefined}})
 a.startTimeLocal='2026-02-30 09:12:00'
 daily.totalSteps=-5
 assert.equal(await read('both'),undefined)
 Object.assign(daily,{totalSteps:0,sleepingSeconds:25480,restingHeartRate:57,bodyBatteryMostRecentValue:81})
 a.startTimeLocal=123
 assert.deepEqual(await read('auto'),{daily:today})
 daily.calendarDate='2026-12-27'
 assert.equal(await read('both'),undefined)
 const before=sealed
 good=false
 await assert.rejects(setSport('session',sender,key),/Schlüssel/)
 assert.equal(sealed,before)
 await setSport('session',sender,'')
 assert.equal(sealed,'')
 assert.deepEqual((await plan(sender,{pinned:['garmin']})).settings.order,['garmin'])
})

test('expired credentials and malformed or oversized sport feeds leave other widgets available',async t=>{
 let calls=0
 t.mock.method(globalThis,'fetch',async url=>{
  calls++
  if(url.endsWith('/token'))return calls===1?new Response('',{status:401}):new Response('test.bearer.token')
  if(url.includes('/activities?'))return new Response('['+' '.repeat(500000)+']')
  return new Response('{incomplete')
 })
 await assert.rejects(setSport('session',sender,'expired-key'),/Schlüssel/)
 const s={...defaults,layout:'both',garmin:true,peak:true}
 const room={me:sender,indoor:null,sport:lockCalendar('test-bad-data','garmin:'+sender)}
 const {settings,fields}=await widgetPlan(s,'',now,true,room)
 assert.equal(calls,4)
 assert.deepEqual(settings.order,['peak'])
 assert.equal(fields.garmin,undefined)
 const expired=lockCalendar(JSON.stringify({access_token:'expired',expires:0}),'coros:'+recipient)
 assert.equal(await sportData(recipient,expired,'auto',day),undefined)
 assert.equal(calls,4)
})

test('COROS binds PKCE to this session, rotates once and parses JSON and event-stream results independently',async t=>{
 const callback=appOrigin()+'/api/coros-callback',start=appOrigin()+'/api/coros-connect'
 let sealed='',refreshes=0,requests=[],denyActivity=false
 t.mock.method(globalThis,'fetch',async(resource,init)=>{
  const url=String(resource)
  if(url===coros+'/connect/register'){
   const params=JSON.parse(init.body)
   assert.deepEqual(params.redirect_uris,[callback])
   return Response.json({client_id:'client',client_secret:'secret'},{status:201})
  }
  if(url===coros+'/oauth2/token'){
   const body=new URLSearchParams(init.body)
   assert.equal(body.get('resource'),coros+'/mcp')
   assert.equal(body.get('client_secret'),'secret')
   const refresh=body.get('grant_type')==='refresh_token'
   if(refresh){
    refreshes++
    assert.equal(body.get('refresh_token'),'rotate1')
   }else{
    assert.ok(body.get('code_verifier')?.length>=43)
    assert.equal(body.get('code'),'code')
   }
   return Response.json({access_token:refresh?'new':'old',token_type:'Bearer',refresh_token:refresh?'rotate2':'rotate1',expires_in:refresh?3600:5})
  }
  if(url.endsWith('/api/eink/internal')){
   const {session,action,previous,user,sport}=JSON.parse(init.body)
   if(action==='refreshSport'){
    assert.equal(user,recipient);assert.equal(previous,sealed)
   }else{
    assert.equal(session,'session');assert.equal(action,'sport')
   }
   sealed=sport
   return Response.json({ok:true})
  }
  assert.equal(url,coros+'/mcp')
  assert.equal(init.headers.get('Authorization'),'Bearer new')
  const {id,method,params}=JSON.parse(init.body)
  if(method==='initialize')return Response.json({jsonrpc:'2.0',id,result:{protocolVersion:'2025-06-18'}},{headers:{'mcp-session-id':'test'}})
  assert.equal(init.headers.get('mcp-session-id'),'test')
  assert.equal(init.headers.get('mcp-protocol-version'),'2025-06-18')
  if(method==='notifications/initialized')return new Response(null,{status:202})
  assert.equal(method,'tools/call')
  requests.push(params)
  const activity=params.name==='querySportRecords'
  const text=activity?'Sport Records — 2025-12-28 to 2026-12-28 (1 records)\n1. Sport(9807) — 2026-12-28\n   Duration: 2:12:38 | Distance: 12.03 km':
   '2026-12-28\nSteps: 4,201 | Resting HR: 55 bpm | Sleep: 7:10'
  const data={jsonrpc:'2.0',id,result:{isError:activity&&denyActivity,content:[{type:'text',text}]}}
  if(activity)return Response.json(data)
  return new Response(new ReadableStream({start(c){
   c.enqueue(Buffer.from(': ping\r\n\r\ndata: {"id":-1}\r\n\r\nevent: message\r\nda'))
   c.enqueue(Buffer.from('ta: '+JSON.stringify(data)+'\r\n\r\n'))
  }}),{headers:{'Content-Type':'text/event-stream'}})
 })
 await assert.rejects(corosAuth(new Request(start),'session',false))
 const res=await corosAuth(new Request(start,{headers:{'Sec-Fetch-Site':'same-origin'}}),'session',false)
 assert.equal(res.status,303)
 const url=new URL(res.headers.get('Location')),state=url.searchParams.get('state')
 assert.equal(url.origin,coros)
 assert.equal(url.searchParams.get('resource'),coros+'/mcp')
 assert.equal(url.searchParams.get('code_challenge_method'),'S256')
 assert.equal(url.searchParams.get('redirect_uri'),callback)
 const cookie=res.headers.get('Set-Cookie')
 assert.match(cookie,/HttpOnly; SameSite=Lax/)
 assert.doesNotMatch(cookie,/secret/)
 const finish=(s,session)=>corosAuth(new Request(callback+'?code=code&state='+s,{headers:{Cookie:cookie.split(';')[0]}}),session,true)
 assert.equal((await finish('invalid','session')).status,400)
 assert.equal((await finish(state,'other')).status,400)
 assert.equal(sealed,'')
 const done=await finish(state,'session')
 assert.equal(done.status,200)
 assert.match(done.headers.get('Set-Cookie'),/Max-Age=0/)
 assert.equal(JSON.parse(unlockCalendar(sealed,'coros:'+recipient)).refresh_token,'rotate1')
 const read=mode=>sportData(recipient,sealed,mode,day)
 const [a,b]=await Promise.all([read('both'),read('activity')])
 assert.equal(refreshes,1)
 assert.equal(JSON.parse(unlockCalendar(sealed,'coros:'+recipient)).refresh_token,'rotate2')
 assert.equal(a.activity.distance,12030)
 assert.equal(a.activity.duration,7958)
 assert.equal(a.activity.sport,'Training')
 assert.deepEqual(a.daily,{date:day,steps:4201,resting:55,sleep:25800,battery:undefined})
 assert.deepEqual(b.activity,a.activity)
 assert.equal(b.daily,undefined)
 assert.equal(requests.length,3)
 assert.deepEqual(requests.find(r=>r.name==='querySportRecords').arguments,{startDate:'20251228',endDate:'20261228',limit:1})
 assert.deepEqual(requests.find(r=>r.name==='queryDailyHealthData').arguments,{startDate:'20261228',endDate:'20261228',metrics:'all'})
 denyActivity=true
 assert.deepEqual(await read('auto'),{daily:a.daily})
 assert.equal(await read('activity'),undefined)
})

test('every sport tile keeps its primary reading with long labels, zero steps or only one source',()=>{
 assert.throws(()=>settingsOf({...defaults,sportMode:'unknown'}))
 const activity={date:day,sport:'Mountainbike Langstreckenrennen',duration:1360}
 const daily={date:day,steps:0,resting:56}
 for(const [w,h] of [[776,72],[576,96],[276,96],[176,216],[176,456]]){
  for(const k of ['garmin','coros']){
   for(const fields of [{activity},{daily},{activity,daily}]){
    const svg=sportTile(k,fields,w,h)
    if(fields.activity)assert.match(svg,/0:22:40/)
    if(fields.daily)assert.match(svg,/0 Schritte/)
    assert.doesNotMatch(svg,/undefined|NaN/)
   }
  }
 }
})
