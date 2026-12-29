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
import {clearSport,rejected} from '../src/server/feed.ts'

const dir=mkdtempSync(join(tmpdir(),'ink4fun-sport-'))
process.env.LOVE_DIR=dir
after(()=>rmSync(dir,{recursive:true,force:true}))
writeFileSync(join(dir,'server.json'),JSON.stringify({internal:'0'.repeat(64),calendarKey:'1'.repeat(64),users:{[sender]:{password:'2'},[recipient]:{password:'3'}}}))
const day='2026-12-28',now=Date.parse(day+'T12:00Z')
const forget=provider=>{for(const part of ['activity','daily'])clearSport(provider+':'+part)}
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
 await assert.rejects(sportData(recipient,sealed,'auto',now))
 const read=mode=>{forget('garmin');return sportData(sender,sealed,mode,now)}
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
 forget('garmin')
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
 const expired=lockCalendar(JSON.stringify({client_id:'expired',access_token:'expired',expires:0}),'coros:'+recipient)
 assert.equal(await sportData(recipient,expired,'auto',now),undefined)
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
 const read=(mode,at=now)=>sportData(recipient,sealed,mode,at)
 const [a,b]=await Promise.all([read('both'),read('activity')])
 assert.equal(refreshes,1)
 assert.equal(JSON.parse(unlockCalendar(sealed,'coros:'+recipient)).refresh_token,'rotate2')
 assert.equal(a.activity.distance,12030)
 assert.equal(a.activity.duration,7958)
 assert.equal(a.activity.sport,'Training')
 assert.deepEqual(a.daily,{date:day,steps:4201,resting:55,sleep:25800,battery:undefined})
 assert.deepEqual(b.activity,a.activity)
 assert.equal(b.daily,undefined)
 assert.equal(requests.length,2)
 assert.deepEqual(requests.find(r=>r.name==='querySportRecords').arguments,{startDate:'20261128',endDate:'20261228',limit:50})
 assert.deepEqual(requests.find(r=>r.name==='queryDailyHealthData').arguments,{startDate:'20261228',endDate:'20261228',metrics:'all'})
 denyActivity=true
 // The last activity survives a failed request, but not a long outage.
 assert.deepEqual(await read('auto',now+61*60000),{activity:a.activity})
 forget('coros')
 assert.deepEqual(await read('auto'),{daily:a.daily})
 assert.equal(await read('activity'),undefined)
})

test('one failed Garmin request keeps the last reading, retries after a minute and gives up after two hours',async t=>{
 const calls=[],down=new Set()
 const a={startTimeLocal:day+' 09:20:00',activityType:{typeKey:'running'},distance:5000,duration:1500}
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.endsWith('/token'))return new Response('test.bearer.token')
  const part=url.includes('/activities?')?'activity':'daily'
  calls.push(part)
  if(down.has(part))throw new DOMException('Timeout','TimeoutError')
  return Response.json(part==='activity'?[a]:{calendarDate:day,totalSteps:1234})
 })
 const sport=lockCalendar('test-outage','garmin:'+sender)
 const read=async minutes=>(await widgetPlan({...defaults,layout:'both',garmin:true},'',now+minutes*60000,false,{me:sender,indoor:null,sport})).fields.garmin
 const activity={activity:{date:day,sport:'Laufen',duration:1500,distance:5000,ascent:undefined,pulse:undefined}}
 const daily={daily:{date:day,steps:1234,sleep:undefined,resting:undefined,battery:undefined}}
 assert.deepEqual(await read(0),activity)
 down.add('activity')
 assert.deepEqual(await read(16),activity)
 assert.equal(calls.length,4)
 await read(16.5)
 assert.equal(calls.length,4)
 a.distance=6000;down.clear()
 assert.equal((await read(17)).activity.distance,6000)
 assert.deepEqual(calls.slice(4),['activity'])
 down.add('activity').add('daily')
 assert.equal((await read(100)).activity.distance,6000)
 assert.equal(await read(140),undefined)
 down.delete('daily')
 assert.deepEqual(await read(142),daily)
})

test('a Garmin token that is withdrawn early is replaced once, a rejected replacement does not loop',async t=>{
 let valid='one.bearer.token',next=valid,tokens=0,reads=0
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url.endsWith('/token')){tokens++;return new Response(next)}
  reads++
  return init.headers.Authorization==='Bearer '+valid?Response.json({calendarDate:day,totalSteps:1234}):new Response('',{status:401})
 })
 const sport=lockCalendar('test-withdrawn','garmin:'+sender)
 const read=minutes=>sportData(sender,sport,'daily',now+minutes*60000)
 assert.equal((await read(0)).daily.steps,1234)
 valid=next='two.bearer.token'
 assert.equal((await read(16)).daily.steps,1234)
 assert.deepEqual([tokens,reads],[2,3])
 valid='unknown'
 assert.equal((await read(32)).daily.steps,1234)
 assert.deepEqual([tokens,reads],[3,5])
})

test('a COROS grant survives a database outage right after its refresh token was redeemed',async t=>{
 const binding='coros:'+recipient
 const seal=g=>lockCalendar(JSON.stringify({client_id:'outage',client_secret:'secret',...g}),binding)
 let sealed=seal({access_token:'old',refresh_token:'one',expires:0}),current='one',offline=true
 const redeemed=[]
 t.mock.timers.enable({apis:['Date'],now})
 t.mock.method(globalThis,'fetch',async(resource,init)=>{
  const url=String(resource)
  if(url===coros+'/oauth2/token'){
   const token=new URLSearchParams(init.body).get('refresh_token')
   redeemed.push(token)
   if(token!==current)return Response.json({error:'invalid_grant'},{status:400})
   current=token==='one'?'two':'three'
   return Response.json({access_token:'for-'+current,token_type:'Bearer',refresh_token:current,expires_in:3600})
  }
  if(url.endsWith('/api/eink/internal')){
   if(offline)throw new TypeError('fetch failed')
   const {previous,sport}=JSON.parse(init.body)
   assert.equal(previous,sealed)
   sealed=sport
   return Response.json({ok:true})
  }
  assert.equal(init.headers.get('Authorization'),'Bearer for-'+current)
  const {id,method}=JSON.parse(init.body)
  if(method==='initialize')return Response.json({jsonrpc:'2.0',id,result:{protocolVersion:'2025-06-18'}})
  if(method==='notifications/initialized')return new Response(null,{status:202})
  return Response.json({jsonrpc:'2.0',id,result:{content:[{type:'text',text:day+'\nSteps: 4,201'}]}})
 })
 const read=async minutes=>{
  t.mock.timers.setTime(now+minutes*60000)
  return (await sportData(recipient,sealed,'daily',Date.now()))?.daily.steps
 }
 assert.equal(await read(0),undefined)
 assert.equal(await read(2),undefined)
 assert.deepEqual(redeemed,['one'])
 offline=false
 assert.equal(await read(4),4201)
 assert.deepEqual(redeemed,['one'])
 assert.equal(JSON.parse(unlockCalendar(sealed,binding)).refresh_token,'two')
 // A longer outage can outlast the unsaved access token as well.
 offline=true
 assert.equal(await read(70),4201)
 assert.equal(await read(190),undefined)
 offline=false
 assert.equal(await read(192),4201)
 assert.deepEqual(redeemed,['one','two','three'])
 assert.equal(JSON.parse(unlockCalendar(sealed,binding)).refresh_token,'three')
})

// Minimal COROS server. Every hook may replace the default answer.
function mockCoros(t,{refresh,save,authorized=()=>true,records=()=>'',health=()=>''}){
 t.mock.method(globalThis,'fetch',async(resource,init)=>{
  const url=String(resource)
  if(url===coros+'/oauth2/token')return refresh(new URLSearchParams(init.body).get('refresh_token'),init)
  if(url.endsWith('/api/eink/internal')){save(JSON.parse(init.body));return Response.json({ok:true})}
  if(!authorized(init.headers.get('Authorization')))return new Response('',{status:401})
  const {id,method,params}=JSON.parse(init.body)
  if(method==='initialize')return Response.json({jsonrpc:'2.0',id,result:{protocolVersion:'2025-06-18'}})
  if(method==='notifications/initialized')return new Response(null,{status:202})
  const text=params.name==='querySportRecords'?records(params.arguments):health()
  return Response.json({jsonrpc:'2.0',id,result:{content:[{type:'text',text}]}})
 })
}
const corosGrant=g=>lockCalendar(JSON.stringify({client_id:'client',...g}),'coros:'+recipient)
const tokens=n=>Response.json({access_token:'access-'+n,token_type:'Bearer',refresh_token:'refresh-'+n,expires_in:30*86400})

test('COROS renews days ahead in the background, so that a slow answer cannot end the connection',async t=>{
 const at=Date.now(),days=n=>at+n*86400000
 let sealed=corosGrant({access_token:'access-1',refresh_token:'refresh-1',expires:days(2),renew:days(-1)}),answer
 const redeemed=[]
 const release=new Promise(resolve=>{answer=()=>resolve(tokens(2))})
 let saved
 const done=new Promise(resolve=>{saved=resolve})
 clearSport('coros')
 mockCoros(t,{refresh:(token,{signal})=>{redeemed.push(token);assert.ok(!signal?.aborted);return release},save:q=>{sealed=q.sport;saved()},health:()=>'Steps: 10'})
 assert.equal((await sportData(recipient,sealed,'daily',at)).daily.steps,10)
 assert.deepEqual(redeemed,['refresh-1'])
 answer();await done
 const next=JSON.parse(unlockCalendar(sealed,'coros:'+recipient))
 assert.equal(next.refresh_token,'refresh-2')
 assert.ok(next.renew>days(26)&&next.renew<next.expires)
})

test('a refused COROS or Garmin login is reported, a withdrawn COROS token is renewed once',async t=>{
 const at=Date.now(),expires=at+20*86400000
 let sealed=corosGrant({access_token:'access-1',refresh_token:'refresh-1',expires}),valid='access-2',refreshes=0,refuse=false
 clearSport('coros')
 mockCoros(t,{refresh:()=>{refreshes++;return refuse?Response.json({error:'invalid_grant'},{status:400}):tokens(2)},
  save:q=>{sealed=q.sport},authorized:h=>h==='Bearer '+valid,health:()=>'Steps: 10'})
 const read=minutes=>sportData(recipient,sealed,'both',at+minutes*60000)
 assert.equal((await read(0)).daily.steps,10)
 assert.equal(refreshes,1)
 assert.ok(!rejected.has('coros'))
 valid='none';refuse=true;sealed=corosGrant({access_token:'access-3',refresh_token:'refresh-3',expires})
 assert.equal(await read(61),undefined)
 assert.ok(rejected.has('coros'))
 await read(63);await read(100)
 assert.equal(refreshes,2)
 clearSport('coros')
 assert.ok(!rejected.has('coros'))

 let calls=0,status=401
 t.mock.method(globalThis,'fetch',async url=>{
  calls++
  return url.endsWith('/token')?new Response(status===200?'test.bearer.token':'',{status}):Response.json({calendarDate:day,totalSteps:7})
 })
 const key=lockCalendar('test-refused','garmin:'+sender)
 const garminRead=minutes=>sportData(sender,key,'daily',now+minutes*60000)
 assert.equal(await garminRead(0),undefined)
 assert.ok(rejected.has('garmin'))
 await garminRead(2)
 assert.equal(calls,1)
 status=200
 clearSport('garmin:token')
 assert.equal((await garminRead(16)).daily.steps,7)
 assert.ok(!rejected.has('garmin'))
})

test('COROS picks the newest activity in any order and never mistakes a goal or a sleep stage for the total',async t=>{
 const sealed=corosGrant({access_token:'access-1',expires:Date.now()+20*86400000})
 const list=['1. Run — 2026-12-20\n   Duration: 30:00 | Distance: 5.00 km','2. Pool Swim — 2026-12-27\n   Duration: 40:00 | Distance: 1.00 km','3. Hike — 2026-12-27\n   Duration: 2:00:00 | Distance: 8.00 km']
 let records=[],health='',asked=[]
 mockCoros(t,{records:q=>{asked.push(q.startDate);return q.startDate==='20251228'?'Sport Records\n\n'+records.join('\n'):recent},health:()=>health})
 let recent=''
 const read=mode=>{clearSport('coros');return sportData(recipient,sealed,mode,now)}
 records=list
 assert.equal((await read('activity')).activity.sport,'Wandern')
 assert.deepEqual(asked,['20261128','20251228'])
 records=[list[2],list[1],list[0]].map((row,i)=>row.replace(/^\d/,i+1))
 const {activity}=await read('activity')
 assert.deepEqual([activity.sport,activity.distance,activity.duration],['Wandern',8000,7200])
 for(const [text,steps,sleep] of [
  ['Goal Steps: 8,000 | Steps: 4,201\nDeep Sleep: 1:20 | Total Sleep: 7:10',4201,25800],
  ['- Steps: 900\n- Deep Sleep Ratio: 27%\n- Sleep: 7.5 h',900,27000],
  ['Steps: 0 | Sleep Score: 91\nDaily Sleep: 7h 57min (incl. naps)',0,28620],
  ['Steps: 5 | Daily Sleep: 8h 30min\nMain Sleep (asleep): 7h 57min',5,28620]
 ]){
  health=text
  const {daily}=await read('daily')
  assert.deepEqual([daily.steps,daily.sleep],[steps,sleep],text)
 }
})

test('activity names are German and short enough for the narrow tile',async t=>{
 const names={treadmill_running:'Laufband',open_water_swimming:'Freiwasser',tennis_v2:'Tennis',resort_skiing_snowboarding_ws:'Skifahren',constructor:'Training',unheard_of:'Training'}
 let type
 t.mock.method(globalThis,'fetch',async url=>url.endsWith('/token')?new Response('test.bearer.token'):
  Response.json([{startTimeLocal:day+' 09:20:00',activityType:{typeKey:type},duration:1500}]))
 for([type] of Object.entries(names)){
  clearSport('garmin')
  assert.equal((await sportData(sender,lockCalendar('test-names','garmin:'+sender),'activity',now)).activity.sport,names[type])
 }
})

test('COROS explains why it cannot be connected from the previous address',async t=>{
 process.env.LOVE_PREVIOUS_ORIGIN='https://old.example'
 t.after(()=>{delete process.env.LOVE_PREVIOUS_ORIGIN})
 t.mock.method(globalThis,'fetch',()=>assert.fail('No client may be registered'))
 const res=await corosAuth(new Request('https://old.example/api/coros-connect',{headers:{Host:'old.example','Sec-Fetch-Site':'same-origin'}}),'session',false)
 assert.equal(res.status,400)
 assert.ok(!res.headers.has('Set-Cookie'))
 const html=await res.text()
 assert.ok(html.includes('<a href="'+appOrigin()+'">')&&html.includes('<a href="/">'))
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
