import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults} from '../src/lib/model.ts'
import {displayFrame,widgetMarkup} from '../src/server/widgets.ts'
import {places,weatherAt,weatherFrom,widgetPlan} from '../src/server/sources.ts'
import {regions,resorts,riskFrom,skiFrom,waterAt,waterStations} from '../src/server/regions.ts'

const now=Date.parse('2026-04-30T22:00Z')

test('weather accepts a clear freezing night and rejects stale or invalid forecasts',async t=>{
 const current={time:'2026-05-01T00:00',temperature_2m:0,apparent_temperature:-3,wind_speed_10m:0,is_day:0,weather_code:0}
 const daily={time:['2026-05-01','2026-05-02','2026-05-03','2026-05-04'],weather_code:[0,71,0,0],
  temperature_2m_min:[-3,-8,0,0],temperature_2m_max:[0,1,2,3],precipitation_probability_max:[0,100,0,0]}
 assert.equal(weatherFrom({current,daily}).state,'Klar')
 t.mock.method(globalThis,'fetch',async()=>Response.json({current,daily}))
 assert.equal((await weatherAt(defaults,now)).time,'00:00')
 await assert.rejects(weatherAt(defaults,now+86400000))
 for(const patch of [{time:'2026-05-01T25:01'},{wind_speed_10m:-1},{is_day:2}])
  assert.throws(()=>weatherFrom({current:{...current,...patch},daily}))
 for(const patch of [{time:daily.time.with(1,'2026-13-02')},{temperature_2m_min:[1,0,0,0]},{precipitation_probability_max:[0,101,0,0]}])
  assert.throws(()=>weatherFrom({current,daily:{...daily,...patch}}))
})

test('a future SLF publication cannot replace the current bulletin',()=>{
 const report={validTime:{startTime:'2026-04-30T16:00Z',endTime:'2026-05-01T06:00Z'},publicationTime:'2026-04-30T16:00Z',
  regions:[{regionID:'CH-5123',name:'Davos'}],dangerRatings:[{mainValue:'high',validTimePeriod:'all_day'}]}
 const next={...report,publicationTime:'2026-05-01T05:00Z',dangerRatings:[{mainValue:'low',validTimePeriod:'all_day'}]}
 assert.deepEqual(riskFrom([null,report,next],'5123',now).ratings,['4 · Gross'])
 assert.equal(riskFrom([{...report,regions:[{regionID:'CH-5123'}]}],'5123',now),undefined)
})

test('closed lifts are valid even when optional piste distances are inconsistent',()=>{
 const status=(time,runs)=>skiFrom('Letzte Aktualisierung: 01.05.2026, '+time+' Anlagen (heute offen / total) 0 / 8 Pisten (heute offen / total) '+runs+' km','2026-05-01')
 const closed=status('00:00','0 / 21,5')
 assert.equal(closed.open,0)
 assert.equal(closed.runs,'0/21,5 km')
 assert.equal(status('00:00','25 / 21,5').runs,'')
 assert.throws(()=>status('28:15','0 / 21,5'))
})

test('place and sector lookups skip malformed rows and return selectable IDs',async t=>{
 const town={name:'Mürren',latitude:46.56,longitude:7.89}
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('open-meteo'))return Response.json({results:[null,{...town,name:''},{...town,latitude:271},town]})
  if(url.includes('warningregion'))return Response.json({sectors:[null,{sector_id:5123,sector_names:{de:'Mürren'}}]})
  return new Response('<loc>https://snow.myswitzerland.com/schneebericht/muerren-123/</loc>')
 })
 assert.deepEqual((await places('Mürren')).map(p=>p.location),['Mürren'])
 assert.deepEqual((await regions('Murren')).map(p=>p.avalancheId),['5123'])
 assert.deepEqual((await resorts(' Mürren ')).map(p=>p.skiId),['muerren-123'])
})

test('pinned gauges keep their space at a season change, zero readings expire without becoming stale values',async t=>{
 const order=['snow','ski','avalanche','water']
 const s={...defaults,order,layout:'both',smart:true,snow:true,snowId:'DAV2',ski:true,avalanche:true,water:true,waterId:'1234'}
 const at=now-179*60000
 const reading=(loc,val,timestamp=at)=>({par:'temperature',loc,val,timestamp:timestamp/1000})
 t.mock.method(Date,'now',()=>now)
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.endsWith('/stations'))return Response.json([null,{code:'DAV2',label:'Bärentälli',type:'SNOW_FLAT',canton_code:'GR',elevation:2558,lat:46.7,lon:9.8}])
  if(url.includes('/DAV2/'))return Response.json([null,{station_code:'DAV2',measure_date:new Date(at).toISOString(),HS:0}])
  if(url.endsWith('/locations'))return Response.json({payload:{1234:{details:{name:'Aare'}},1235:null,1237:{details:{name:'Aare Süd'}}}})
  return Response.json({payload:[null,reading('1234',7,at-30000),reading('1234',0),reading('1235',-1),reading('1236',null),reading('1237',4,now+60000)]})
 })
 const plan=time=>widgetPlan({...s,pinned:['snow','water']},'',time,true)
 const {fields,settings}=await plan(now)
 assert.deepEqual(settings.order,['snow','water'])
 assert.equal(fields.snow.cm,0)
 assert.equal(fields.water.degrees,0)
 assert.deepEqual(await waterStations('Aare'),[{waterId:'1234',waterStation:'Aare'}])
 assert.equal((await waterAt('1235',now)).degrees,-1)
 for(const id of ['1236','1237'])assert.equal(await waterAt(id,now),undefined)
 const expired=await plan(now+120000)
 assert.deepEqual(expired.settings.order,['snow','water'])
 assert.equal(expired.fields.snow,undefined)
 assert.equal(expired.fields.water,undefined)
})

test('calendar and ski report keep both reserved places across midnight, source failure and reopening',async t=>{
 const day=Date.parse('2026-12-18T23:00:00Z')
 const s={...defaults,layout:'both',agenda:true,ski:true,skiId:'berg-1812',resort:'Bergbahnen am See',pinned:['agenda','ski']}
 let date='18.12.2026',lifts=3
 t.mock.method(globalThis,'fetch',async url=>{
  assert.match(url,/\/berg-1812\/$/)
  return new Response('<h1>Schneebericht Bergbahnen am See</h1>Letzte Aktualisierung: '+date+', 07:29 Anlagen (heute offen / total) '+lifts+' / 13')
 })
 const read=async time=>{
  const plan=await widgetPlan(s,'',time)
  assert.deepEqual(plan.settings.order,['agenda','ski'])
  const panel=await displayFrame(undefined,s,'',time)
  const preview=await displayFrame(undefined,s,'',time,true)
  assert.deepEqual(panel.visible,['agenda','ski'])
  assert.equal(panel.layout,'right')
  assert.equal(panel.calendarIssue,'unavailable')
  assert.deepEqual(panel.page,preview.page)
  return widgetMarkup(plan.settings,plan.fields,time).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
 }
 assert.match(await read(day-60000),/3\/13/)
 const overnight=await read(day)
 assert.match(overnight,/Kalender nicht erreichbar/)
 assert.match(overnight,/Bergbahnen am See/)
 assert.match(overnight,/Kein aktueller Bericht/)
 assert.doesNotMatch(overnight,/3\/13|0\/13/)
 date='19.12.2026'
 lifts=0
 assert.match(await read(day+8*3600000),/0\/13/)
 lifts=8
 assert.match(await read(day+8.5*3600000),/8\/13/)
})
