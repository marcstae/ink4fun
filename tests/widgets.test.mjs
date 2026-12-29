import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,widgets,displayLayout,required,incomplete} from '../src/lib/model.ts'
import {settingsOf,storedSettings} from '../src/server/security.ts'
import {sources,boardFrom,peakFor,weatherFrom,places,stations,snowFrom,snowStations} from '../src/server/sources.ts'
import {widgetMarkup,widgetSlots} from '../src/server/widgets.ts'
import {paint} from '../src/server/render.ts'
import {line,paragraph,width} from '../src/server/typeset.ts'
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
 const settings=storedSettings(old)
 assert.deepEqual(settings.order,['news','peak','agenda','weather','departures','snow',...widgets.slice(6)])
 assert.ok(settings.peak&&!settings.departures&&!settings.busy&&!('wiki' in settings))
 assert.throws(()=>settingsOf({...old,order:['wiki','wiki','news','agenda']}))
 assert.throws(()=>settingsOf({...all,stationId:'1234&other=5'}))
 assert.throws(()=>settingsOf({...all,stationId:''}))
 assert.throws(()=>settingsOf({...all,region:'z'.repeat(91)}))
 const legacy=storedSettings({...all,order:widgets.slice(0,5)})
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
test('saved settings survive a release with one more widget and a rollback, browser input stays strict',()=>{
 const pinned=['news','agenda'],saved={...all,order:widgets.toReversed(),pinned}
 // Today's row read by a later release, whichever widget is the new one.
 for(const key of widgets){
  const {[key]:_,...row}={...saved,order:saved.order.filter(k=>k!==key)}
  const next=storedSettings(row)
  assert.deepEqual(next.order,[...row.order,key])
  assert.equal(next[key],defaults[key])
  assert.deepEqual(next.pinned,pinned.filter(k=>k!==key))
  assert.throws(()=>settingsOf(row),{status:400})
 }
 // A row of a later release read after going back.
 const later={...saved,order:['birthday',...saved.order],birthday:true,pinned:['birthday',...pinned]}
 assert.deepEqual(storedSettings(later),settingsOf(saved))
 assert.throws(()=>settingsOf(later),{status:400})
 for(const broken of [{},{order:null},{order:['news','news',7]}])assert.deepEqual(new Set(storedSettings(broken).order),new Set(widgets))
})
test('app and server ask for the same missing choice',()=>{
 for(const [key,[,text]] of Object.entries(required)){
  const s={...defaults,layout:'both',[key]:true,level:'town',compare:true,detourKm:key==='fuel'?NaN:0}
  assert.equal(incomplete(s),key)
  assert.throws(()=>settingsOf(s),{status:400,message:text})
  assert.equal(incomplete({...s,layout:'full'}),undefined)
  assert.equal(incomplete({...s,[key]:false}),undefined)
 }
 assert.equal(incomplete({...all,votes:true,fuel:true}),undefined)
})
test('one calendar uses the same title weight and blue time labels throughout, including all-day events',()=>{
 const slots=[['Morgen','13:15','Kino'],['So 20.12.','Ganztags','Kino'],['So 27.12.','Ganztags','Kino']].map(([day,time,title])=>({day,time,title}))
 const s={...all,order:['peak','news','agenda']}
 const svg=widgetMarkup(s,{agenda:slots},now)
 const glyphs=[...svg.matchAll(/<path fill="(\w+)" shape-rendering="crispEdges" transform="translate\([^)]+\)" d="([^"]+)"><title>([^<]+)<\/title>/g)]
 const titles=glyphs.filter(g=>g[3]==='Kino')
 assert.equal(titles.length,3)
 assert.ok(titles.every(g=>g[1]==='black'&&line(0,0,176,'Kino','reading').includes(g[2])))
 assert.deepEqual(glyphs.filter(g=>g[1]==='blue').map(g=>g[3]),['13:15','Ganztags','Ganztags'])
 const later=widgetMarkup(s,{agenda:[...slots,{day:'Mo 28.12.',time:'12:30',title:'Mittag'}]},now)
 for(const x of [0,200,400])assert.ok(later.includes(line(x,51,176,'Kino','reading')))
 const data=[{...slots[0],time:'Ganztags',title:'Weihnachtsessen mit der Familie'},
  {day:'Sa 26.12.',time:'19:00',title:'Volleyball'},{day:'Sa 26.12.',time:'21:15',title:'Spieleabend'},slots[2]]
 const words=widgetMarkup(s,{agenda:data},now).replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
 assert.match(words,/Weihnachtsessen mit der Familie/)
 assert.match(words,/Volleyball.*Spieleabend.*Kino/)
})
test('a single event on a wide strip keeps its time next to the title',()=>{
 for(const [w,h] of [[800,96],[600,120]]){
  const svg=widgetMarkup(all,{agenda:fields.agenda.slice(0,1)},now,[],[{kind:'agenda',x:0,y:480-h,w,h}])
  const x=text=>Number(svg.match(new RegExp('translate\\((\\d+)[^>]+><title>'+text+'</title>'))[1])
  assert.equal(x('19:00'),x('Weihnachtsessen mit Mia und Noah'))
 }
})
test('capital accents never cost the second event, and a busy day keeps the month below it',()=>{
 const draw=(list,w,h)=>widgetMarkup(all,{agenda:list.map(([day,time,title])=>({day,time,title}))},now,[],[{kind:'agenda',x:w===200?600:0,y:480-h,w,h}])
 for(const [first,second] of [['Kino','Ferien Österreich'],['Übung','Kino'],['Écublens','Ägypten']]){
  const svg=draw([['Heute','19:00',first],['Do 31.12.','10:00',second]],300,120)
  assert.ok(svg.includes('<title>'+first+'</title>')&&svg.includes('<title>'+second+'</title>'),first+' · '+second)
 }
 const busy=draw([['Heute','09:00','Standup'],['Heute','12:00','Mittag'],['Heute','19:00','Kino'],['Morgen','08:00','Zahnarzt'],['Do 24.12.','18:00','Bescherung']],200,480)
 for(const text of ['Standup','Mittag','Kino','Zahnarzt','Bescherung','Dezember 2026'])assert.ok(busy.includes('<title>'+text+'</title>'),text)
})
test('the last value of a list stays in one piece',()=>{
 const rows=[...paragraph(0,0,276,38,'Schlaf 7:04 h · Ruhepuls 57 · Body Battery 81',['strong','label']).svg.matchAll(/<title>([^<]+)</g)].map(m=>m[1])
 assert.ok(rows.some(r=>r.includes('Body Battery 81')),rows.join(' / '))
})
test('capital accents clear the clip, the calendar badge and descenders on the previous line',async()=>{
 const draw=async svg=>{
  const page=new Uint8Array(frameSize).fill(0x11)
  await paint(page,svg)
  return page
 }
 const snow={...fields.snow,name:'Écublens'}
 const weather=widgetMarkup({...all,order:['weather'],location:'Ålesund'},fields,now)
 const strip=widgetMarkup({...all,order:['snow'],snow:true},{snow},now)
 for(const svg of [weather,strip]){
  assert.match(svg,/Ålesund|Écublens/)
  assert.deepEqual(await draw(svg),await draw(svg.replace('overflow="hidden"','overflow="visible"')))
 }
 const s={...all,order:['news','weather','peak','agenda']}
 const slot=widgetSlots(s).at(-1)
 const svg=widgetMarkup(s,{agenda:[{day:'Heute',time:'Ganztags',title:'École de ski'}]},now,[],[slot])
 assert.match(svg,/École de ski/)
 const agenda=await draw(svg)
 for(const y of [24,25]){
  const start=(slot.y+12+y)*400+(slot.x+12)/2
  assert.ok(agenda.subarray(start,start+12).every(b=>b===0x11))
 }
 const text=paragraph(0,0,width('Tag','lead'),60,'Tag Été',['lead'])
 assert.ok(text.fits&&text.svg.includes('Été'))
 const page=await draw(text.svg)
 assert.ok(page.subarray(18*400,19*400).every(b=>b===0x11))
 const event={...all,countdown:true,event:'Tag für Émile',eventDate:'2026-12-25',order:['peak','countdown']}
 const side=widgetSlots(event).at(-1)
 const countdown=widgetMarkup(event,{},now,[],[side])
 assert.match(countdown,/7 Tage.*Tag für Émile/)
 const gap=(side.y+12+147)*400+(side.x+12)/2
 assert.ok((await draw(countdown)).subarray(gap,gap+88).every(b=>b===0x11))
})
test('a tall calendar fills spare space with a whole month, never at the expense of events',()=>{
 const s={...all,order:['agenda']}
 const rows=['Heute','Morgen','So 20.12.','Mo 21.12.','Di 22.12.'].map((day,i)=>({day,time:i?'Ganztags':'Jetzt',title:'Termin '+i}))
 const view=(agenda,date=now)=>widgetMarkup(s,{agenda},date)
 const three=[...rows.slice(0,2),{...rows[2],title:'Schlittenfahren in Engelberg'}]
 for(const date of ['2026-12-31','2027-01-31','2027-02-28']){
  const svg=view(three,Date.parse(date+'T10:00Z'))
  assert.match(svg,/Engelberg/)
  assert.match(svg,/<path fill="blue"[^>]*><title>Jetzt<\/title>/)
  assert.match(svg,/<circle [^>]*fill="red"/)
  assert.ok(svg.includes('<title>'+Number(date.slice(8))+'</title>'))
 }
 assert.match(view(rows.slice(0,4)),/Dezember 2026/)
 assert.match(view(rows),/Termin 4/)
 assert.doesNotMatch(view(rows),/Dezember 2026/)
})
test('Swiss cross is white on red and the SLF chart uses a complete, ordered 24-hour series',async()=>{
 const page=new Uint8Array(frameSize).fill(0x11)
 const s={...defaults,votes:true,layout:'both'}
 const votes={date:'2026-12-18',scope:'Schweiz',items:[{title:'Test',yes:50}]}
 await paint(page,widgetMarkup(s,{votes},now))
 const pixel=(x,y)=>page[(396+y)*400+((12+x)>>1)]>>(x%2?0:4)&15
 for(const x of [5,11,17])for(const y of [5,11,17])assert.equal(pixel(x,y),x===11||y===11?1:3)
 const samples=Array.from({length:25},(_,i)=>reading(60*i,i+26))
 const render=snow=>widgetMarkup({...defaults,snow:true,layout:'both'},{snow},now)
 const complete=snowFrom(gauge,samples,now)
 assert.deepEqual(complete.history,samples.map(v=>v.HS).reverse())
 assert.match(render(complete),/<polyline/)
 const gap=snowFrom(gauge,samples.toSpliced(12,1),now)
 assert.equal(gap.change,-24)
 assert.doesNotMatch(render(gap),/<polyline/)
 assert.doesNotMatch(render(snowFrom(gauge,samples.slice(0,24),now)),/24 h|polyline/)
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
  {stations:[null,{id:null,name:'Ohne ID'},{id:'8500564',name:station.station},{id:'8500564',name:station.station}]}:
  {results:['Rüfenach','Rüfenacht','Rüfenach'].map((name,i)=>({name,latitude:47,longitude:8,admin1:i===1?'Kanton Bern':'Kanton Aargau',country_code:'CH'}))}))
 assert.deepEqual(await stations('Rüfenach'),[station])
 assert.deepEqual((await places('Rüfenach')).map(p=>[p.location,p.region]),[['Rüfenach','Aargau'],['Rüfenacht','Bern']])
})
test('a congested departure board keeps the line and uses the right day even across midnight',()=>{
 const s={...all,order:['departures','peak']}
 const at=Date.parse('2026-12-18T22:56Z')
 const rows=[{time:at+600000,line:'IR15',platform:'8 AB',delay:123,to:'Genève-Aéroport'},
  {time:at+25*3600000,line:'S14',platform:'12',delay:0,to:'Luzern'}]
 const svg=widgetMarkup(s,{departures:{at,rows}},at)
 for(const text of ['+1T 00:06','+123','IR15','Genève-Aéroport','+2T 00:56','S14'])assert.ok(svg.includes(text))
 assert.doesNotMatch(svg,/\.\.\./)
})
test('a short SRF ending stays with the surrounding headline',()=>{
 const s={...all,order:['peak','news','agenda']}
 const svg=widgetMarkup(s,{news:{title:'Spital Wetzikon – Stadt bietet Angestellten nun Unterstützung',date:now}},now)
 assert.doesNotMatch(svg,/<title>nun<|\.\.\./)
 assert.match(svg.replace(/<[^>]+>/g,' ').replace(/\s+/g,' '),/Stadt bietet Angestellten nun Unterstützung/)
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
