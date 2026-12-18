import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,widgets,displayLayout} from '../src/lib/model.ts'
import {settingsOf} from '../src/server/security.ts'
import {sources,boardFrom,peakFor,weatherFrom,places,stations,snowFrom,snowStations} from '../src/server/sources.ts'
import {widgetMarkup,widgetSlots} from '../src/server/widgets.ts'
import {paint} from '../src/server/render.ts'
import {frameSize,valid} from '../src/lib/panel.ts'
import {peaks} from '../src/server/peaks.ts'

const now=Date.parse('2026-12-18T10:00Z')
const station={stationId:'8500564',station:'Rüfenach AG, Dorf'}
const all={...defaults,...station,layout:'right',weather:true,agenda:true,news:true,departures:true,peak:true}
const forecast={current:{time:'2026-12-18T11:00',temperature_2m:3.2,apparent_temperature:1.1,wind_speed_10m:8,is_day:1,weather_code:45},
 daily:{time:[18,19,20,21].map(d=>'2026-12-'+d),weather_code:[45,1,71,85],precipitation_probability_max:[21,3,90,81],temperature_2m_max:[5,6,5,4],temperature_2m_min:[1,2,-2,-4]}}
const bus={category:'B',number:'374',to:'Brugg AG, Bahnhof/Zentrum',stop:{departureTimestamp:now/1000+300,delay:2}}
const gauge={code:'DAV2',label:'Bärentälli',type:'SNOW_FLAT',canton_code:'GR',elevation:2558,lat:46.698,lon:9.819}
const reading=(minutes,cm)=>({station_code:'DAV2',measure_date:new Date(now-minutes*60000).toISOString(),HS:cm})
const fields={snow:snowFrom(gauge,[reading(1440,53),reading(0,51)],now),weather:weatherFrom(forecast),peak:peakFor('2026-12-18',defaults),departures:boardFrom({stationboard:[bus]},now),
 news:{title:'Internationale Kindsentführung – Was bringt Eltern dazu, ihr Kind zu entführen?',link:'https://www.srf.ch/',date:now},
 agenda:[{day:'Heute',time:'19:00',title:'Weihnachtsessen mit Mia und Noah'},{day:'Di 22.12.',time:'09:30',title:'Training'}]}
test('upgrade an existing display with Wikipedia without invalidating its order or masking options',()=>{
 const old={...defaults,layout:'bottom',wiki:true,weather:true,busy:false,order:['news','wiki','agenda','weather']}
 const settings=settingsOf(old)
 assert.deepEqual(settings.order,['news','peak','agenda','weather','departures','snow',...widgets.slice(6)])
 assert.ok(settings.peak&&!settings.departures&&!settings.busy&&!('wiki' in settings))
 assert.throws(()=>settingsOf({...old,order:['wiki','wiki','news','agenda']}))
 assert.throws(()=>settingsOf({...all,stationId:'1234&other=5'}))
 assert.throws(()=>settingsOf({...all,stationId:''}))
 assert.throws(()=>settingsOf({...all,region:'z'.repeat(91)}))
 const legacy=settingsOf({...all,order:widgets.slice(0,5)})
 assert.deepEqual(legacy.order,widgets)
 assert.equal(legacy.snow,false)
 assert.throws(()=>settingsOf({...all,snow:true}))
 assert.throws(()=>settingsOf({...all,snowId:'../DAV2'}))
 assert.equal(displayLayout(all),'both')
 assert.equal(displayLayout({...all,layout:'full'}),'full')
 assert.equal(displayLayout({...all,peak:false,agenda:false}),'both')
 assert.equal(displayLayout({...all,peak:false,agenda:false,departures:false}),'right')
 assert.equal(displayLayout({...defaults,layout:'right'}),'full')
})
test('calendar, headlines and measurements fit all placements and do not touch a card',async()=>{
 for(const k of widgets.slice(0,6)){
  const others=widgets.slice(0,6).filter(key=>key!==k)
  for(const n of [1,2,3,4]){
   const order=[...others.slice(0,n-1),k]
   const s={...defaults,...station,order,layout:'both',...Object.fromEntries(order.map(key=>[key,true]))}
   const svg=widgetMarkup(s,fields,now)
   assert.doesNotMatch(svg,/undefined|NaN|…|Open-Meteo|Wikipedia/)
   assert.equal(svg.match(/<svg x=/g).length,n)
   const tiles=widgetSlots(s)
   assert.deepEqual(tiles.map(t=>t.kind),order)
   const words=svg.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
   for(const text of {news:['SRF News','Was bringt Eltern dazu, ihr Kind zu entführen?'],agenda:['Weihnachtsessen mit Mia und Noah'],
    departures:['374','11:05','+2','Brugg AG, Bhf./Zentrum'],weather:['Gefühlt 1°','21 %','8 km/h'],peak:[fields.peak.title],
    snow:['Bärentälli','51 cm','-2 cm','24 h','WSL / SLF']}[k])assert.ok(words.includes(text),k+' '+n+': '+words)
   const page=new Uint8Array(frameSize).fill(0x11)
   await paint(page,svg)
   assert.ok(valid(page,frameSize)&&page.some(b=>b!==0x11))
   const layout=displayLayout(s)
   const w=layout==='bottom'?640:600,top=layout==='right'?60:0
   for(let y=0;y<w*3/5;y++){
    const start=(y+top)*400+(layout==='bottom'?40:0)
    assert.ok(page.subarray(start,start+w/2).every(b=>b===0x11))
   }
  }
 }
})
test('extreme Swiss winter forecasts and validity times stay readable at minimum size',()=>{
 const day={min:-21,max:-11,rain:100,code:71,date:'2026-12-19'}
 const weather={...fields.weather,wind:126,state:'Nieselregen',degrees:-12,feels:-19,days:Array(4).fill(day)}
 const avalanche={region:'Davos',ratings:['Früh · 2+ · Mässig','Spät · 3− · Erheblich'],until:now+3600000}
 for(const order of [['weather','avalanche'],['news','peak','weather','avalanche']]){
  const svg=widgetMarkup({...all,order,avalanche:true,location:'La Chaux-de-Fonds'},{...fields,weather,avalanche},now)
  const text=svg.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
  for(const t of ['La Chaux-de-Fonds','-21°','-11°','Gefühlt -19°','100 %','126 km/h','Früh · 2+ · Mässig','Spät · 3- · Erheblich','Bis 18.12. 12:00','Davos'])assert.ok(text.includes(t),text)
 }
})
test('forecast states, real Swiss coordinates, delays and cancelled departures',()=>{
 assert.equal(fields.weather.state,'Nebel')
 assert.equal(fields.weather.days[2].min,-2)
 assert.throws(()=>weatherFrom({...forecast,current:{...forecast.current,wind_speed_10m:null}}))
 for(const [code,name] of [[0,'Sonnig'],[3,'Bedeckt'],[57,'Nieselregen'],[68,'Schnee'],[82,'Schauer'],[85,'Schnee'],[95,'Gewitter']]){
  const weather=weatherFrom({...forecast,current:{...forecast.current,weather_code:code}})
  assert.equal(weather.state,name)
 }
 const rows=boardFrom({stationboard:[bus,{...bus,cancelled:true},{...bus,stop:{departureTimestamp:1}},{...bus,stop:{...bus.stop,prognosis:{departure:'2026-12-18T11:09:00+0100'}}}]},now).rows
 assert.deepEqual(rows.map(r=>[r.line,r.delay]),[['374',2],['374',4]])
 assert.equal(new Set(peaks.map(p=>p[0])).size,366)
 assert.ok(peaks.every(([,h,c,e,n])=>h>500&&h<5000&&c&&e>2480000&&e<2840000&&n>1070000&&n<1300000))
 assert.ok(fields.peak.link.startsWith('https://map.geo.admin.ch/')&&fields.peak.km<300)
 assert.notEqual(peakFor('2026-12-19',defaults).title,fields.peak.title)
})
test('places and stops use separate, stable choices and keep the canton',async t=>{
 t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('opendata')?
  {stations:[{id:null,name:'Ohne ID'},{id:'8500564',name:station.station},{id:'8500564',name:station.station}]}:
  {results:['Rüfenach','Rüfenacht','Rüfenach'].map((name,i)=>({name,latitude:47,longitude:8,admin1:i===1?'Kanton Bern':'Kanton Aargau',country_code:'CH'}))}))
 assert.deepEqual(await stations('Rüfenach'),[station])
 assert.deepEqual((await places('Rüfenach')).map(p=>[p.location,p.region]),[['Rüfenach','Aargau'],['Rüfenacht','Bern']])
})
test('a slow first SRF response is used and a temporary feed failure keeps the last valid story',async t=>{
 let requests=0
 t.mock.method(globalThis,'fetch',async()=>{
  if(++requests>1)throw new Error('offline')
  await new Promise(resolve=>setTimeout(resolve,400))
  return new Response('<item><title>Schweiz</title><link>https://www.srf.ch/test</link><pubDate>'+new Date(now).toUTCString()+'</pubDate></item>')
 })
 const fetchNews=async minutes=>(await sources({...defaults,news:true},'',now+minutes*60000,minutes>0)).news?.title
 assert.deepEqual(await Promise.all([fetchNews(0),fetchNews(0)]),['Schweiz','Schweiz'])
 assert.equal(requests,1)
 assert.equal(await fetchNews(21),'Schweiz')
 assert.equal(await fetchNews(22),'Schweiz')
 assert.equal(await fetchNews(721),undefined)
})
test('SLF snow height uses the right sensor, exact 24 h changes, no fabricated zeros or stale values',async t=>{
 const samples=[reading(0,null),reading(30,0),reading(1470,5),reading(0,-99),reading(-30,120),{...reading(0,100),station_code:'DAV3'}]
 assert.equal(snowFrom(gauge,samples,now).change,-5)
 assert.equal(snowFrom(gauge,[reading(0,0)],now).change,null)
 assert.throws(()=>snowFrom(gauge,[reading(181,12)],now))
 assert.throws(()=>snowFrom(gauge,[reading(0,null)],now))
 let offline=false
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.endsWith('/stations'))return Response.json([gauge,{...gauge,code:'DAV3',type:'WIND'},{...gauge,code:'SLF2',label:'Davos Stilli'}])
  if(url.includes('open-meteo'))return Response.json({results:[{name:'Davos',latitude:46.8,longitude:9.83,admin1:'Graubünden',country_code:'CH'}]})
  assert.ok(url.includes('/DAV2/measurements'))
  if(offline)throw new Error('offline')
  return Response.json(samples)
 })
 const result=await snowStations('Davos')
 assert.deepEqual(result.map(s=>s.snowId),['SLF2','DAV2'])
 assert.equal(result[1].km,11)
 assert.deepEqual(await snowStations('Barentalli'),await snowStations('DAV2'))
 const selected={...defaults,snow:true,snowId:'DAV2'}
 const get=async minutes=>(await sources(selected,'',now+minutes*60000,true)).snow
 assert.equal((await get(0)).cm,0)
 offline=true
 assert.equal((await get(33)).cm,0)
 assert.equal(await get(122),undefined)
})
