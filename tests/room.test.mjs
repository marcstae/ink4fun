import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,sender,recipient,swissTime,widgets} from '../src/lib/model.ts'
import {settingsOf,storedSettings} from '../src/server/security.ts'
import {climateFor,readRoom} from '../src/server/room.ts'
import {roomStatus,sources,weatherFrom,widgetPlan,withVisibleWidgets} from '../src/server/sources.ts'
import {airFrame,airReceipt,airRemaining,airConfirmed,cardConfirmed,roomAfterAir} from '../src/server/air.ts'
import {sha} from '../src/server/security.ts'
import {frameSize,valid} from '../src/lib/panel.ts'

const now=Date.parse('2026-02-21T12:00Z'),minute=60000,hour=60*minute
const inside=(me,humidity,at=now,temperature=22)=>({me,indoor:{temperature,humidity,at}})
const out=(at=now)=>({at,temperature:17,humidity:60})
const settings=(latitude=46)=>({...defaults,layout:'both',climate:true,latitude,longitude:7})
function weather(time='2026-02-21T13:00',offset=3600){
 const start=Date.parse(time+'Z')
 const iso=h=>new Date(start+h*hour).toISOString().slice(0,16)
 return {utc_offset_seconds:offset,
  current:{time,temperature_2m:17.3,relative_humidity_2m:60,precipitation:0,apparent_temperature:17,weather_code:1,wind_speed_10m:9.8,is_day:1},
  daily:{time:[0,24,48,72].map(h=>iso(h).slice(0,10)),weather_code:[1,2,3,0],
   temperature_2m_max:[21,20,21,22],temperature_2m_min:[1,2,3,4],precipitation_probability_max:[0,0,0,0]},
  hourly:{time:Array.from({length:48},(_,i)=>iso(i-24)),temperature_2m:Array.from({length:48},(_,i)=>i<=24?17:26)}}
}

test('existing display preferences retain all pins, layout and order, coach starts on and can be disabled',()=>{
 const {climate,climateCoach,garmin,coros,sportMode,...old}=defaults
 const order=widgets.filter(k=>!['climate','garmin','coros'].includes(k)).reverse()
 const config=storedSettings({...old,order,agenda:true,news:true,pinned:['news','agenda']})
 assert.deepEqual(config.order,[...order,'climate','garmin','coros'])
 assert.equal(config.garmin,false)
 assert.equal(config.coros,false)
 assert.equal(config.sportMode,'auto')
 assert.deepEqual(config.pinned,['news','agenda'])
 assert.equal(config.layout,'full')
 assert.equal(config.climate,false)
 assert.equal(config.climateCoach,true)
 const next={...config,climate:true,climateCoach:false,pinned:['climate','agenda']}
 assert.deepEqual(settingsOf(next),next)
 for(const invalid of ['yes',1,[],null]){
  assert.throws(()=>settingsOf({...next,climateCoach:invalid}))
  assert.throws(()=>settingsOf({...next,climate:invalid}))
 }
})

test('accept an atomic, recently measured pair only, including both valid zeroes',()=>{
 const parse=(t,h,age)=>readRoom(new Headers({'X-Temperature':t,'X-Humidity':h,'X-Climate-Age':age}))
 for(const [t,h,age] of [['-40.0','0.0','299'],['0','0','0'],['60.0','100.0','30']])
  assert.deepEqual(parse(t,h,age),{temperature:+t,humidity:+h,age:+age})
 for(const age of ['300','301','1.0','-1','','1, 1'])assert.equal(parse('0','100',age),undefined)
 for(const bad of ['','NaN','1e1','Infinity','1,2','1.11','0x10','1, 2','+3','2e-4']){
  assert.equal(parse('21',bad,0),undefined)
  assert.equal(parse(bad,'40',0),undefined)
 }
 for(const [t,h] of [['20','100.1'],['60.1','50'],['-40.1','50'],['0','-0.1']])assert.equal(parse(t,h,'0'),undefined)
 for(const obj of [{},{'X-Temperature':'21.0'},{'X-Humidity':'40.0'}])assert.equal(readRoom(new Headers(obj)),undefined)
})

test('keep outdoor decimals and distinguish both Swiss 02:15 readings, rejecting the missing spring hour',()=>{
 for(const [time,offset] of [['2026-03-29T01:45',3600],['2026-03-29T03:00',7200],['2026-10-25T02:15',7200],['2026-10-25T02:15',3600]]){
  const w=weatherFrom(weather(time,offset))
  assert.equal(w.outdoor.at,Date.parse(time+'Z')-offset*1000)
  assert.equal(swissTime(w.outdoor.at),time)
  assert.equal(w.outdoor.mean24,17)
  assert.equal(w.outdoor.temperature,17.3)
  assert.equal(w.outdoor.wind,9.8)
  assert.equal(w.degrees,17)
 }
 assert.equal(weatherFrom(weather('2026-03-29T02:15')).outdoor,undefined)
 const partial=weather()
 partial.hourly.time=[null,'bad']
 assert.equal(weatherFrom(partial).outdoor.mean24,undefined)
 partial.current.relative_humidity_2m=null
 assert.equal(weatherFrom(partial).outdoor,undefined)
 const shuffled=weather()
 shuffled.hourly.time=[26,25,25,46,29,27].map(i=>shuffled.hourly.time[i])
 shuffled.hourly.temperature_2m=[12,14,15,13,NaN,28]
 assert.deepEqual(weatherFrom(shuffled).hours.map(p=>[p.at-now,p.temperature]),[[hour,15],[2*hour,12],[3*hour,28]])
})

test('full-screen coach requires a confirmed card, fresh advice and room before the next delivery',async t=>{
 const s={...settings(49.1),layout:'full',climate:false}
 const id='a'.repeat(15),hash='0'.repeat(64)
 const base={phase:4,id,ack:id,shown:now-30*minute,time:now,next:0,hash}
 let calls=0
 t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json(weather())})
 const show=(overrides={},request='ready',humidity=65,when=now)=>airFrame(
  inside(recipient,humidity,when),s,{...base,time:when,...overrides},request,overrides.hash||hash)
 for(const patch of [{phase:0},{phase:2},{ack:''},{ack:'white'},{id:'white',ack:'white'},
  {shown:now-30*minute+1},{shown:0},{next:now+20*minute},{time:now+10*hour}])
  assert.equal(await show(patch),undefined)
 for(const request of ['',id,'other'])assert.equal(await show({},request),undefined)
 for(const time of ['2026-02-21T05:59Z','2026-02-21T21:45Z']){
  const at=Date.parse(time)
  assert.equal(await show({shown:at-hour},'ready',65,at),undefined)
 }
 assert.equal(calls,0)
 const screen=await show()
 assert.ok(valid(screen,frameSize))
 const receipt=sha(screen)
 const active={ack:'air',hash:receipt}
 assert.deepEqual(airReceipt(recipient,receipt),{base:id,started:now})
 assert.equal(airReceipt(sender,receipt),undefined)
 assert.equal(await show(active,id,65,now+14*minute),'hold')
 assert.equal(airRemaining(recipient,now+14*minute),60)
 assert.equal(await show(active,id,65,now+15*minute),undefined)
 assert.equal(await show(active,id,61,now+14*minute),undefined,'hysteresis tail')
 assert.equal(await show({...active,id:'b'.repeat(15)},id),undefined)
 assert.equal(await show({...active,ack:''},id),undefined,'lost receipt')
 assert.equal(await show({...active,next:now+minute},id),undefined)
 assert.equal(calls,1)
 cardConfirmed(recipient)
 assert.equal(airReceipt(recipient,receipt),undefined)
 assert.equal(await show(active,id),undefined)
})

test('coalesce weather, never block the app on the forecast, separate both rooms and expire advice on weather failure',async t=>{
 const pending=Promise.withResolvers(),s=settings(46.1)
 let calls=0
 t.mock.method(globalThis,'fetch',async url=>{
  const q=new URL(url).searchParams
  assert.equal(q.get('past_hours'),'24')
  assert.match(q.get('current'),/relative_humidity_2m/)
  assert.match(q.get('current'),/precipitation/)
  assert.equal(q.get('hourly'),'temperature_2m')
  if(calls++)throw Error('offline')
  return pending.promise
 })
 const a=inside(sender,65),b=inside(recipient,40)
 const result=Promise.all([sources(s,'',now,false,a),sources(s,'',now,false,b)])
 assert.equal((await roomStatus(a,s,now)).advice,null)
 assert.equal(calls,1)
 pending.resolve(Response.json(weather()))
 const [first,second]=await result
 assert.equal(first.climate.advice.kind,'dry')
 assert.equal(second.climate.advice.kind,'none')
 assert.equal((await roomStatus(a,s,now)).advice.kind,'dry')
 for(const age of [31*minute,hour,hour+1,3*hour]){
  const fresh=await sources(s,'',now+age,false,inside(sender,65,now+age))
  assert.equal(fresh.climate.advice?.kind,age>hour?undefined:'dry')
  assert.equal(fresh.climate.stale,false)
 }
})

test('no weather request for missing, stale or disabled coaching, hidden screen or full pin list',async t=>{
 const s=settings(46.2)
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')})
 const pending=await widgetPlan(s,'',now,false,{me:sender,indoor:null})
 assert.deepEqual(pending.settings.order,['climate'])
 const r=inside(sender,68)
 const stale=await widgetPlan(s,'',now+hour+1,false,r)
 assert.ok(stale.fields.climate.stale&&!stale.fields.climate.advice)
 assert.equal((await roomStatus(r,{...s,climateCoach:false},now)).advice,null)
 await widgetPlan({...s,layout:'full'},'',now,false,r)
 const more={...s,peak:true,countdown:true,eventDate:'2028-01-01',trip:true,news:true,departures:true}
 const fields={...stale.fields,peak:{},trip:{},news:{},departures:{rows:[{}]}}
 assert.ok(!withVisibleWidgets(more,now,fields).order.includes('climate'))
 assert.ok(withVisibleWidgets({...more,pinned:['climate']},now,fields).order.includes('climate'))
 const pins=['trip','peak','countdown','agenda']
 await widgetPlan({...s,agenda:true,trip:true,peak:true,countdown:true,eventDate:'2028-01-01',pinned:pins},'',now,false,r)
 assert.equal(fetch.mock.callCount(),0)
})

test('panel holds noise, not a threshold crossing, new advice, stale weather or a changed location',()=>{
 const s=settings(46.4),base=now+4*hour
 const panel=(min,rh,dt=min,config=s,mode='panel')=>climateFor(inside(sender,rh,base+min*minute),config,base+min*minute,out(base+dt*minute),mode)
 assert.equal(panel(0,69,-55).advice.urgent,false)
 assert.equal(panel(5,70,-50).advice.urgent,true)
 assert.equal(panel(10,71).at,base+5*minute)
 assert.equal(panel(11,71).at,base+11*minute)
 assert.equal(panel(12,72,12,s,'state').humidity,72)
 assert.equal(panel(13,43,13,s,'preview').humidity,43)
 assert.equal(panel(14,72).humidity,71)
 assert.equal(panel(15,63.1).humidity,63.1)
 assert.equal(panel(20,68.1).humidity,68.1)
 assert.equal(panel(49,68).humidity,68.1)
 assert.equal(panel(50,68).humidity,68)
 assert.equal(panel(51,62).advice.kind,'dry')
 assert.equal(panel(52,61,52,settings(46.5)).advice.kind,'none')
})

test('late results cannot undo a location change, and a background refresh keeps hysteresis without showing a stale tip',()=>{
 const base=now+8*hour,s=settings(47.7)
 const check=(min,rh,place=s)=>climateFor(inside(sender,rh,base+min*minute),place,base+min*minute,out(base),'panel')
 assert.equal(check(1,63).advice.kind,'dry')
 check(0,40,settings(47))
 check(0,42)
 const current=inside(sender,61,base+2*minute)
 assert.equal(climateFor(current,s,base+2*minute,undefined,'state').advice,null)
 assert.equal(check(2,61).advice.kind,'dry')
 assert.equal(check(3,57).advice.kind,'none')
})

const card='c'.repeat(15),visible='1'.repeat(64)
async function offer(start,s,humidity=65,temperature=22){
 const row={phase:4,id:card,ack:card,shown:start-hour,time:start,next:0,hash:visible}
 const page=await airFrame(inside(sender,humidity,start,temperature),s,row,'ready',visible)
 assert.ok(valid(page,frameSize))
 return sha(page)
}
const restored=(room,s,time,id=card)=>roomAfterAir(room,s,{phase:4,id,time})

test('follow-up requires a confirmed full-screen tip and a subsequent sensor reading, never a preview or a second device',async t=>{
 const start=now+24*hour,s=settings(47.8),end=start+15*minute
 t.mock.method(globalThis,'fetch',async()=>Response.json(weather(swissTime(start))))
 const hash=await offer(start,s)
 airConfirmed(recipient,hash)
 airConfirmed(sender,visible)
 assert.equal(restored(inside(sender,65,end),s,end).followUp,undefined)
 const receipt=await offer(start,s)
 airConfirmed(sender,receipt)
 const panel=async(sample,time,preview=false)=>{
  const plan=await widgetPlan(s,'',time,preview,restored(sample,s,time))
  return plan.fields.climate
 }
 assert.equal((await panel(inside(recipient,65,end),end)).followUp,undefined)
 assert.equal((await panel(inside(sender,65,end-minute),end)).followUp,undefined,'measurement from the active overlay')
 assert.equal(airReceipt(sender,receipt),undefined)
 assert.equal(airRemaining(sender,end),0)
 cardConfirmed(sender,card)
 const fresh=end+minute,r=inside(sender,65,fresh)
 assert.equal((await panel(inside(sender,49,fresh),fresh,true)).followUp,undefined)
 assert.equal((await roomStatus(r,s,fresh)).followUp,undefined)
 assert.equal((await panel(r,fresh)).followUp,'dry')
 assert.equal((await panel(r,fresh,true)).followUp,undefined)
 assert.equal((await roomStatus(r,s,fresh)).followUp,undefined)
 assert.equal((await panel(r,fresh+10000)).followUp,'dry')
 const still=await panel(inside(sender,66,fresh+5*minute),fresh+5*minute)
 assert.equal(still.followUp,'dry')
 assert.equal(still.at,fresh,'minor changes still respect the half-hour panel interval')
 const tail=await panel(inside(sender,61,fresh+10*minute),fresh+10*minute)
 assert.equal(tail.advice.tail,true)
 assert.equal(tail.followUp,undefined,'the half-hour snapshot cannot keep a resolved tip')
 assert.equal((await panel(inside(sender,65,fresh+11*minute),fresh+11*minute)).followUp,undefined)
})

test('early dismissal waits for a new sample, cooling stays distinct and expires within three hours',async t=>{
 const start=now+48*hour,s=settings(47.9)
 t.mock.method(globalThis,'fetch',async()=>Response.json(weather(swissTime(start))))
 airConfirmed(sender,await offer(start,s,45,27))
 const panel=(time,at=time)=>climateFor(restored(inside(sender,45,at,27),s,time),s,time,out(time),'panel')
 assert.equal(panel(start+minute,start).followUp,undefined)
 assert.equal(airRemaining(sender,start+minute),0)
 cardConfirmed(sender,card)
 assert.equal(panel(start+5*minute).followUp,'cool')
 assert.equal(panel(start+3*hour-1).followUp,'cool')
 assert.equal(panel(start+3*hour).followUp,undefined)
})

test('cleared follow-ups cannot reappear when a sensor, weather source, card or setting returns',async t=>{
 let start=now+48*hour
 t.mock.method(globalThis,'fetch',async()=>Response.json(weather(swissTime(start))))
 const s=settings(48.2)
 for(const change of [
  {id:'b'.repeat(15)},{config:{climateCoach:false}},{config:{climate:false}},{config:{layout:'full'}},
  {config:{longitude:8}},{config:{order:s.order.toReversed()}},{hidden:true},
  {missing:true},{age:6*minute+1},{weatherAge:45*minute+1},{offline:true},{humidity:50},{humidity:45,temperature:27}
 ]){
  start+=24*hour
  airConfirmed(sender,await offer(start,s))
  const panel=(now,patch={})=>{
   const config={...s,...patch.config}
   const sample=inside(sender,patch.humidity??65,now-(patch.age??0),patch.temperature)
   if(patch.missing)sample.indoor=null
   if(patch.hidden)cardConfirmed(sender)
   const room=restored(sample,config,now,patch.id)
   return climateFor(room,config,now,patch.offline?undefined:out(now-(patch.weatherAge??0)),'panel')
  }
  assert.equal(panel(start+15*minute).followUp,'dry')
  assert.equal(panel(start+25*minute,change)?.followUp,undefined,JSON.stringify(change))
  assert.equal(panel(start+26*minute).followUp,undefined,JSON.stringify(change))
 }
})

test('PWA polls cannot suppress a concurrent panel result, and older panels cannot clear a newer hint',async t=>{
 const start=now+16*24*hour,s=settings(48.3),time=start+15*minute
 t.mock.method(globalThis,'fetch',async()=>Response.json(weather(swissTime(start))))
 airConfirmed(sender,await offer(start,s))
 const panel=(room,at)=>climateFor(room,s,at,out(at),'panel')
 const first=restored(inside(sender,65,time),s,time)
 assert.equal((await roomStatus(first,s,time+1)).followUp,undefined)
 assert.equal(panel(first,time).followUp,'dry')
 const slow=restored(inside(sender,65,time),s,time+2)
 const newer=restored(inside(sender,65,time),s,time+3)
 slow.followUp(null) // The older widget selection has just finished with the room tile hidden.
 assert.equal(panel(newer,time+3).followUp,'dry')
 const clear=restored(inside(sender,48,time+5*minute),s,time+5*minute)
 await roomStatus(clear,s,time+5*minute+1)
 assert.equal(panel(clear,time+5*minute).followUp,undefined)
 const later=time+10*minute
 assert.equal(panel(restored(inside(sender,65,later),s,later),later).followUp,undefined)
})
