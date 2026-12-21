import {test} from 'node:test'
import assert from 'node:assert/strict'
import {climateFreshMs,outdoorMean24,roomClimate,validClimate} from '../src/lib/climate.ts'

const now=Date.parse('2026-10-25T01:10Z'),hour=3600000
const reading=(temperature,humidity,at=now)=>({temperature,humidity,at})
const previous=(kind,at=now-1800000)=>({at,advice:{kind}})
const advice=(t,rh,out,humidity,extras={},prev)=>roomClimate(reading(t,rh),{...reading(out,humidity),...extras},now,true,prev).advice
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.02,`${actual} ≠ ${expected}`)

test('absolute humidity, dew point and saturation including dry air and frost',()=>{
 for(const [t,rh,g,dew] of [[20,50,8.64,9.27],[0,100,4.85,0],[-10,80,1.89,-12.79],[22.7,52,10.51,12.35]]){
  const room=roomClimate(reading(t,rh),null,now)
  close(room.absolute,g)
  close(room.dewPoint,dew)
  assert.equal(room.advice,null)
 }
 const dry=roomClimate(reading(20,0),null,now)
 assert.equal(dry.dewPoint,null)
 assert.equal(dry.absolute,0)
 for(const temperature of [-40,-.1,0,21.5,60]){
  assert.equal(roomClimate(reading(temperature,100),null,now).dewPoint,temperature)
 }
})

test('rejects partial, implausible or future samples, preserving valid indoor values without weather',()=>{
 const inside=reading(21,65),outside=reading(4,80)
 const expected=roomClimate(inside,null,now)
 for(const invalid of [null,undefined,{},reading(60.1,40),reading(-40.1,50),reading(23,-.1),reading(23,100.1),
  ...[NaN,Infinity,-Infinity,null,'',false,'21'].flatMap(v=>[reading(v,40),reading(21,v)]),
  ...[0,-1,now+1,NaN,Infinity,now+.5,String(now)].map(v=>reading(21,65,v))]){
  assert.equal(roomClimate(invalid,outside,now),null)
  assert.deepEqual(roomClimate(inside,invalid,now),expected)
 }
 assert.equal(validClimate(0,0),true)
 assert.equal(roomClimate(inside,outside,NaN),null)
 assert.deepEqual(roomClimate(inside,outside,now,false,previous('dry')),expected)
})

test('old readings never produce advice, stale indoor values remain identifiable',()=>{
 const inside=reading(21,65),outside=reading(4,80)
 assert.equal(roomClimate(inside,outside,now+climateFreshMs).advice.kind,'dry')
 const later=now+climateFreshMs+1
 const old=roomClimate(inside,reading(4,80,later),later)
 assert.ok(old.stale)
 assert.equal(old.at,now)
 assert.equal(old.advice,null)
 const fresh=roomClimate(reading(21,65,later),outside,later)
 assert.equal(fresh.stale,false)
 assert.equal(fresh.advice,null)
})

test('24-hour mean prefers observations, ignores duplicate hours, handles Zurich autumn clock change',()=>{
 const hours=Array.from({length:49},(_,i)=>({at:Date.parse('2026-10-25T01:00Z')+(i-24)*hour,temperature:i<=24?10:-6}))
 hours[0].temperature=40
 hours.at(-1).temperature=40
 close(outdoorMean24(hours.toReversed(),now),10)
 close(outdoorMean24(hours.slice(24),now),(10-23*6)/24)
 const short=hours.slice(19,24)
 assert.equal(outdoorMean24([...short,...short,null,{at:now,temperature:null},{at:now,temperature:1000}],now),undefined)
 assert.equal(outdoorMean24([],now),undefined)
 close(outdoorMean24(hours.slice(19,25),now),10)
})

test('dashboard winter examples: cold corners, thermal inertia and muggy outdoor air',()=>{
 const cold=advice(21.5,60,2,85)
 assert.equal(cold.kind,'dry')
 assert.equal(cold.urgent,true)
 close(cold.wallTemperature,13.7)
 close(cold.wallHumidity,95.57)
 assert.equal(advice(21.6,46,3,85).kind,'none')
 assert.equal(advice(22.7,52,0,85).kind,'dry')
 assert.equal(advice(22.7,52,0,85,{mean24:5}).kind,'none')
 assert.equal(advice(24,65,28,70).kind,'none')
 assert.equal(advice(24,65,28,70).wallTemperature,24)
 assert.equal(advice(22,62,15,60).kind,'dry')
 assert.equal(advice(22,61.9,15,60).kind,'none')
 assert.equal(advice(22,70,15,60).urgent,true)
})

test('airing duration changes at all temperature and wind thresholds, rain is a separate hint',()=>{
 for(const [temperature,normal,windy] of [[-5,4,3],[-4.9,5,4],[5,5,4],[5.1,8,6],[10,8,6],[10.1,12,8],
  [15,12,8],[15.1,15,11],[20,15,11],[20.1,20,14]]){
  const dry=advice(25,65,temperature,50,{wind:24.9,precipitation:.29})
  assert.equal(dry.minutes,normal)
  assert.equal(dry.rain,false)
  const rain=advice(25,65,temperature,50,{wind:25,precipitation:.3})
  assert.equal(rain.minutes,windy)
  assert.equal(rain.rain,true)
  assert.match(rain.text,new RegExp('^'+windy+' Min'))
  assert.ok(rain.reason.length>0)
 }
 assert.deepEqual(advice(21.5,60,2,85,{wind:Infinity,precipitation:NaN,mean24:null}),advice(21.5,60,2,85))
})

test('cooling needs a meaningful temperature difference and tolerable absolute humidity',()=>{
 const cool=advice(26,50,23,55)
 assert.equal(cool.kind,'cool')
 assert.equal(cool.minutes,0)
 assert.equal(cool.urgent,false)
 const rain=advice(26,50,23,55,{precipitation:1})
 assert.ok(rain.rain&&rain.reason!==cool.reason)
 assert.equal(advice(26,50,23.1,55).kind,'none')
 assert.equal(advice(32.3,45,29.3,45).kind,'cool')
 assert.equal(advice(34.1,47.9,31.1,60.8,{},previous('cool')).tail,false)
 assert.equal(advice(32.3,45,30.8,45,{},previous('cool')).kind,'cool')
 assert.equal(advice(25.9,50,20,55).kind,'none')
 assert.equal(advice(28,50,21,60).urgent,true)
 assert.equal(advice(27.5,40,22,99).kind,'none')
 assert.equal(advice(28,70,21,60).kind,'dry')
})

test('outside air must remove at least 1 g/m³ to dry or add at most 2 g/m³ to cool',()=>{
 const water=(t,rh)=>roomClimate(reading(t,rh),null,now).absolute
 for(const [t,rh,out,limit,kind] of [[22,65,20,-1,'dry'],[27,50,22,2,'cool']]){
  const threshold=100*(water(t,rh)+limit)/water(out,100)
  assert.equal(advice(t,rh,out,threshold-.01).kind,kind)
  const above=advice(t,rh,out,threshold+.01)
  assert.equal(above.kind,'none')
  assert.ok(above.reason.length>0)
 }
})

test('hysteresis continues only the same recent recommendation within its own thresholds',()=>{
 const corner=advice(22.7,52,6,80,{mean24:6},previous('dry'))
 assert.ok(corner.tail&&corner.kind==='dry'&&corner.wallHumidity>76&&corner.wallHumidity<80)
 assert.equal(advice(22.7,52,6,80,{mean24:6}).kind,'none')
 assert.equal(advice(21.5,60,2,85,{},previous('dry')).tail,false)
 for(const kind of ['dry','cool']){
  const a=advice(25.5,59,20,50,{},previous(kind))
  assert.equal(a.kind,kind)
  assert.ok(a.tail)
 }
 assert.ok(advice(22,58,15,60,{},previous('dry')).tail)
 assert.equal(advice(22,57.9,15,60,{},previous('dry')).kind,'none')
 assert.ok(advice(25,50,23.5,50,{},previous('cool')).tail)
 assert.equal(advice(25,50,23.6,50,{},previous('cool')).kind,'none')
 for(const at of [now-climateFreshMs-1,now+1,NaN]){
  assert.equal(advice(22,61,15,60,{},previous('dry',at)).kind,'none')
 }
})

test('valid sensor range yields finite, consistent quantities, including at both humidity extremes',()=>{
 for(const temperature of [-40,-.1,0,10,21.5,25.9,26,28,40,60]){
  let previousAbsolute=-1
  for(const humidity of [0,.1,1,20,40,60,69.9,80,99.9,100]){
   const room=roomClimate(reading(temperature,humidity),null,now)
   assert.ok(room.absolute>previousAbsolute)
   previousAbsolute=room.absolute
   if(humidity>0)assert.ok(Number.isFinite(room.dewPoint)&&room.dewPoint<=temperature)
   for(const outside of [-40,-5,0,10,20,25,30,60])for(const rh of [0,20,50,80,100]){
    const a=advice(temperature,humidity,outside,rh)
    assert.ok([a.wallTemperature,a.wallHumidity,a.outdoor.absolute].every(Number.isFinite))
    assert.ok(a.wallTemperature<=temperature&&a.wallTemperature>=Math.min(temperature,outside))
    if(a.kind==='dry')assert.ok(a.minutes>=3&&a.minutes<=20&&a.outdoor.absolute<=room.absolute-1)
    if(a.kind==='cool')assert.ok(outside<=temperature-3&&a.outdoor.absolute<=room.absolute+2)
    if(a.kind==='none')assert.ok(!a.urgent&&!a.minutes)
   }
  }
 }
})
