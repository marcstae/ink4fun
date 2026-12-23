import {test} from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {defaults,widgets,displayLayout,cantons} from '../src/lib/model.ts'
import {eligibleWidgets,todayOrder} from '../src/lib/visibility.ts'
import {settingsOf,storedSettings} from '../src/server/security.ts'
import {decorate,displayFrame,widgetMarkup,widgetSlots} from '../src/server/widgets.ts'
import {peakFor,withVisibleWidgets} from '../src/server/sources.ts'
import {detailTile} from '../src/server/tiles.ts'
import {tripFor} from '../src/server/trips.ts'
import {countdown,animal} from '../src/server/moments.ts'
import {frameSize,valid} from '../src/lib/panel.ts'
import {paint} from '../src/server/render.ts'
import {paintPhoto} from '../src/server/pictures.ts'
import {photoForPanel} from '../src/server/daily.ts'

const now=Date.parse('2026-12-18T17:00Z')
const chosen=(...keys)=>({...defaults,layout:'right',order:keys,...Object.fromEntries(keys.map(k=>[k,true]))})
const iso=ms=>new Date(ms).toISOString().slice(0,10)
const inDay=86400000

test('different idea and canton each day, seasonal suggestions including leap day',()=>{
 for(const year of [2027,2028]){
  const days=[],titles=new Set(),regions=new Set()
  for(let ms=Date.UTC(year,0,1);ms<Date.UTC(year+1,0,1);ms+=inDay){
   const day=iso(ms),trip=tripFor(day),link=new URL(trip.link)
   assert.ok(trip.title&&trip.detail&&cantons.includes(trip.canton))
   assert.equal(link.origin,'https://www.google.com')
   assert.ok(link.searchParams.get('query').includes(trip.title))
   assert.notEqual(days.at(-1)?.canton,trip.canton)
   if(/Schlittschuhe|schlitteln|Weihnachten/.test(trip.detail))assert.match(day,/-(0[12]|12)-/)
   days.push(trip);titles.add(trip.title);regions.add(trip.canton)
  }
  assert.equal(titles.size,days.length)
  assert.equal(regions.size,26)
  assert.match(tripFor(year+'-12-24').detail,/Fischotter/)
 }
})
test('when there is room, times and seasons never hide a usable widget',async()=>{
 const config={...chosen('departures','snow','water','countdown'),event:'Reise',eventDate:'2027-01-17',smart:true}
 const data={departures:{rows:[{}]},snow:{},water:{}}
 const order=time=>withVisibleWidgets(config,Date.parse(time),data).order
 for(const time of ['2026-12-17T05:00Z','2026-12-19T17:00Z','2027-01-17T20:00Z'])assert.deepEqual(order(time),config.order)
 assert.deepEqual(order('2027-01-17T23:00Z'),['departures','snow','water'])
 assert.deepEqual(order('2027-07-01T16:00Z'),['departures','snow','water'])
 const spare={...config,news:true,peak:true,order:['news','peak',...config.order]}
 assert.deepEqual(withVisibleWidgets(spare,now,data).order,config.order)
 const empty=withVisibleWidgets({...chosen('news','agenda','departures'),smart:true},now,{agenda:[],departures:{rows:[]}})
 assert.deepEqual(empty.order,['agenda','departures'])
 const off={...config,layout:'full',pinned:['water']}
 assert.deepEqual(eligibleWidgets(off,now),[])
 const frame=await displayFrame(undefined,off,'',now,true)
 assert.equal(frame.layout,'full')
 assert.ok(frame.page.every(c=>c===0x11))
})
test('when space is tight, Zurich time sets priority across seasons and DST',()=>{
 const order=['departures','snow','water','countdown','trip','peak']
 const config={...chosen(...order),eventDate:'2027-01-17',smart:true}
 const data={departures:{rows:[{}]},snow:{},water:{},trip:{},peak:{}}
 const shows=(time,key)=>withVisibleWidgets(config,Date.parse(time),data).order.includes(key)
 for(const [at,commute] of [['2026-12-18T07:59Z',true],['2026-12-18T08:00Z',false],['2026-12-19T05:00Z',false],
     ['2027-03-29T03:59Z',false],['2027-03-29T04:00Z',true],['2027-03-29T07:00Z',false]]){
  const selected=withVisibleWidgets({...config,news:true,order:[...order,'news']},Date.parse(at),{...data,news:{}}).order
  assert.equal(selected.includes('departures'),commute,at)
  assert.equal(selected.length,4)
 }
 assert.equal(shows('2026-12-17T05:00Z','countdown'),false)
 assert.equal(shows('2026-12-18T05:00Z','countdown'),true)
 assert.equal(shows('2027-07-01T04:00Z','water'),true)
 assert.equal(shows('2027-07-01T04:00Z','snow'),false)
})
test('all 366 trip and summit labels fit the four panel layouts',()=>{
 for(let t=Date.UTC(2028,0,1);t<Date.UTC(2029,0,1);t+=inDay){
  const day=iso(t),data={trip:tripFor(day),peak:peakFor(day,defaults)}
  for(const kind of ['trip','peak'])for(const [w,h] of [[176,216],[276,96],[576,96],[776,72]]){
   const markup=detailTile(kind,w,h,data,defaults,t)
   assert.ok(markup.includes('<title>')&&!markup.includes('...'),kind+' '+day+' '+w)
  }
 }
})
test('one switch handles overflow, time-sensitive widgets and daily rotation',()=>{
 const s={...defaults,layout:'right',smart:true}
 const pool=['news','trip','peak','animal','weather','fuel','votes']
 const all=new Set()
 for(let i=0;i<36;i++){
  const time=now+i*inDay
  const visible=todayOrder(s,pool,time)
  assert.equal(visible.length,4)
  assert.deepEqual(visible.slice(0,3),pool.slice(0,3))
  assert.deepEqual(todayOrder(s,pool,time),visible)
  visible.forEach(k=>all.add(k))
 }
 assert.equal(all.size,pool.length)
 assert.deepEqual(todayOrder({...s,smart:false},widgets,now),widgets.slice(0,4))
 const legacy={layout:'right',news:true,trip:true,peak:true,weather:true,air:true,apod:true,animal:true}
 assert.equal(settingsOf(legacy).smart,true)
 assert.equal(settingsOf({...legacy,smart:false}).smart,false)
 const upgraded=settingsOf({layout:'right',trip:true,animal:true,rotate:['trip','animal']})
 assert.equal(upgraded.smart,true)
 assert.ok(!('rotate' in upgraded)&&!('when' in upgraded))
 assert.equal(settingsOf({layout:'right',weather:true,when:{waste:'eve',warnings:'data'}}).smart,false)
 assert.deepEqual(todayOrder(s,['air','news'],now),['air','news'])
 assert.deepEqual(todayOrder(s,[],now),[])
})
test('retired widgets disappear from saved schedules without changing the remaining order or explicit pins',()=>{
 const order=widgets.toReversed()
 const old={layout:'both',order:['warnings',...order,'waste'],waste:true,warnings:true,agenda:true,news:true,
  when:{waste:'eve',warnings:'data'},rotate:['waste','warnings']}
 const next=storedSettings(old)
 assert.deepEqual(next.order,order)
 assert.deepEqual(next.pinned,['agenda'])
 assert.deepEqual(settingsOf(next),next)
 assert.ok(!next.smart&&!('waste' in next)&&!('warnings' in next))
 assert.deepEqual(storedSettings({...old,pinned:[]}).pinned,[])
 assert.deepEqual(storedSettings({...old,pinned:['news','weather','waste']}).pinned,['news'])
 for(const pinned of [null,{},'agenda',['waste'],['invalid'],['news','news'],widgets.slice(0,5)])assert.throws(()=>settingsOf({...next,pinned}))
 for(const invalid of [null,{},[...order,'bad'],[...order.slice(1),order[1]]])assert.throws(()=>settingsOf({...next,order:invalid}))
})
test('pins reserve slots in either selection mode even on source failure, until the event has passed',async()=>{
 const s={...chosen('trip','peak','news','animal','agenda','water','countdown'),pinned:['water','agenda','countdown'],eventDate:'2026-12-17'}
 const data={trip:{},peak:{},news:{},agenda:[],water:{degrees:0}}
 for(const smart of [false,true]){
  for(let i=0;i<31;i++){
   const selected=withVisibleWidgets({...s,smart},now+i*inDay,data).order
   assert.deepEqual(selected.slice(-2),['agenda','water'])
   assert.equal(selected.length,4)
  }
  const free=withVisibleWidgets({...s,smart},now,{...data,water:undefined}).order
  assert.equal(free.length,4)
  assert.ok(free.includes('agenda')&&free.includes('water')&&!free.includes('countdown'))
  const fullyPinned={...s,smart,pinned:['animal','agenda','water','news']}
  for(const fields of [data,{}])assert.deepEqual(withVisibleWidgets(fullyPinned,now,fields).order,['news','animal','agenda','water'])
 }
 const frame=await displayFrame(undefined,{...chosen('agenda'),pinned:['agenda']},'',now,true)
 assert.equal(frame.calendarIssue,'unavailable')
 assert.deepEqual(frame.visible,['agenda'])
 assert.ok(valid(frame.page,frameSize))
})
test('every pin gets its place even if all external sources are down',()=>{
 for(const key of widgets)for(const smart of [true,false]){
  const s={...chosen(...widgets),eventDate:'2027-01-01',pinned:[key],smart}
  assert.ok(withVisibleWidgets(s,now,{}).order.includes(key),key)
 }
})
test('every order of up to four widgets tiles the remaining area without overlap',()=>{
 let count=0
 function check(order){
  if(order.length){
   const s=chosen(...order),slots=widgetSlots(s)
   const layout=displayLayout(s)
   const card={x:0,y:0,w:layout==='bottom'?800:600,h:layout==='right'?480:layout==='both'?360:384}
   assert.equal(slots.length,order.length)
   const panel=[card,...slots]
   assert.equal(panel.reduce((n,r)=>n+r.w*r.h,0),800*480)
   for(const [i,r] of panel.entries()){
    assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=800&&r.y+r.h<=480&&r.w>0&&r.h>0)
    if(['air','apod'].includes(r.kind))assert.equal(r.x,600)
    for(const t of panel.slice(0,i))assert.ok(r.x>=t.x+t.w||t.x>=r.x+r.w||r.y>=t.y+t.h||t.y>=r.y+r.h)
   }
   count++
  }
  if(order.length<4)for(const k of widgets)if(!order.includes(k))check([...order,k])
 }
 check([])
 assert.equal(count,61489)
})
test('settings refuse invalid dates, identifiers, rotations, rules and cost inputs',()=>{
 assert.deepEqual(settingsOf({...defaults}),defaults)
 for(const patch of [{smart:'no'},{smart:1},{when:{agenda:'eve'}},{when:{trip:'month'}},{when:{news:'constructor'}},{when:[]},{rotate:['air','air']},{rotate:['bad']},
 {skiId:'../../resort'},{waterId:'12?foo'},{avalancheId:'../'},{eventDate:'2027-02-29'},{symbol:'__proto__'},{event:'x'.repeat(49)},
 {layout:'right',countdown:true},{layout:'right',level:'town',votes:true},{level:'city'},{consumption:0},{detourKm:-1},{fillLitres:NaN}]){
  assert.throws(()=>settingsOf({...defaults,...patch}),JSON.stringify(patch))
 }
})
test('countdown follows calendar days, motifs change each day and follow conditions',()=>{
 const s={...defaults,event:'A & B',eventDate:'2027-03-29'}
 const view=day=>countdown(s,day,176,216)
 assert.match(view('2027-03-27'),/2 Tage/)
 assert.match(view('2027-03-28'),/1 Tag</)
 assert.match(view('2027-03-29'),/Heute/)
 assert.match(view('2027-03-29'),/A &amp; B/)
 const art=(day,code)=>animal(s,day,code,176,216)
 assert.notEqual(art('2026-12-24',0).cell,art('2026-12-25',0).cell)
 assert.equal(art('2026-12-24',0).weather,'sun')
 assert.equal(art('2026-12-24',73).weather,'snow')
 assert.equal(art('2026-12-24',undefined).weather,'cloud')
})
test('all 64 daily watercolours render at postcard size and stay inside their tile',async()=>{
 const images=new Set()
 for(const code of [0,3,65,85]){
  const cells=new Set()
  for(let i=0;i<16;i++){
   const when=now+i*86400000,slots=[]
   const s={...chosen('animal','news','trip'),pet:'both',layout:'bottom'}
   const fields={weather:{code}}
   widgetMarkup(s,fields,when,slots)
   const [{art,x,y,w,h}]=slots
   const tile=widgetSlots(s).find(t=>t.kind==='animal')
   assert.ok(x>=tile.x&&x+w<=tile.x+tile.w&&y>=tile.y&&y+h<=tile.y+tile.h)
   assert.equal(art.cell>=8,Math.floor(when/86400000)%2===1)
   cells.add(art.cell)
   const page=new Uint8Array(frameSize).fill(17)
   await paintPhoto(page,slots[0])
   assert.ok(valid(page,frameSize))
   const ink=page.filter(v=>v!==17)
   assert.ok(ink.length>300)
   images.add(Buffer.from(ink).toString('base64'))
  }
  assert.equal(cells.size,16)
 }
 assert.equal(images.size,64)
})
test('missing images and unreadable charts yield their space to another widget',async()=>{
 const photo=async(width,color)=>photoForPanel(await sharp({create:{width,height:120,channels:3,background:color}}).png().toBuffer())
 assert.equal((await photo(180,'white')).picture,undefined)
 assert.equal((await photo(180,'black')).picture,undefined)
 assert.equal((await photo(640,'black')).picture,undefined)
 await assert.rejects(photoForPanel(Buffer.from('not an image')))
 const s=chosen('apod','air','trip','news','weather','peak')
 const data={apod:{video:true},air:{picture:Buffer.from('test')},news:{},weather:{},peak:{},trip:{}}
 assert.deepEqual(withVisibleWidgets(s,now,data).order,['air','trip','news','weather'])
})
test('a damaged photo leaves the other widget intact and shows the same fallback as a missing photo',async t=>{
 const s={...chosen('agenda','apod'),pinned:['agenda','apod']}
 const agenda=[{day:'Heute',title:'Bahnhof',time:'13:15'}]
 const apod={picture:Buffer.from('broken'),date:'2026-12-18',title:'Test',credit:'Test'}
 const actual=new Uint8Array(frameSize).fill(17),expected=actual.slice()
 const warn=t.mock.method(console,'warn',()=>{})
 await decorate(actual,s,{agenda,apod},now)
 await decorate(expected,s,{agenda},now)
 assert.equal(warn.mock.callCount(),1)
 assert.equal(warn.mock.calls[0].arguments.at(-1),'apod')
 assert.ok(Buffer.from(actual).equals(expected))
 assert.ok(actual.subarray(0,240*400).some(v=>v!==17))
})
test('both daily photos keep a full column even when selected after other widgets',async()=>{
 const picture=await sharp({create:{width:156,height:102,channels:3,background:'#163972'}}).png().toBuffer()
 const source={picture,title:'A sample photo',date:'2026-12-18',credit:'Test'}
 const data={apod:source,air:{...source,date:'1946'},trip:tripFor('2026-12-18')}
 for(const layout of ['right','bottom','both']){
  const s={...chosen('trip','apod','air'),layout}
  const slots=[]
  widgetMarkup(s,data,now,slots)
  assert.equal(slots.length,2)
  assert.ok(slots.every(s=>s.x===612&&s.w===176&&s.h>=120))
  const page=new Uint8Array(frameSize).fill(17)
  await decorate(page,s,data,now)
  assert.ok(valid(page,frameSize))
  for(const {x,y,w,h} of slots){
   assert.ok(x>=0&&y>=0&&x+w<=800&&y+h<=480&&x%2===0&&w%2===0)
   const row=(y+Math.floor(h/2))*400
   assert.ok(page.subarray(row+x/2,row+(x+w)/2).some(v=>v!==17))
  }
 }
})
test('all new tiles fit the six-colour panel on the right, below and in both strips',async()=>{
 const keys=widgets.slice(6)
 const fields={apod:{title:'Nebula',date:'2026-12-18',credit:'NASA',video:true},air:{title:'Bern · BE',date:'1946',credit:'© swisstopo'},
 trip:tripFor('2026-12-18'),votes:{scope:'Bund',date:'2027-02-28',items:[],next:{title:'Drei Vorlagen',date:'2027-02-28'}},
 fuel:{price:1.665,at:now,comparison:{price:1.76,date:'2026-12-17',litres:26,net:2.29}},ski:{title:'Titlis',open:3,total:8,runs:'12/80 km',time:'14:00'},
 water:{degrees:7,at:now},avalanche:{region:'Davos',ratings:['2 · Mässig'],until:now+3600000}}
 const page=new Uint8Array(frameSize)
 for(const [layout,n] of [['right',1],['right',2],['right',3],['bottom',1],['bottom',2],['bottom',3],['both',4]]){
  for(let i=0;i<keys.length;i++){
   const order=Array.from({length:n},(_,j)=>keys[(i+j)%keys.length])
   const s={...chosen(...order),layout,event:'Wochenende im Berner Oberland',eventDate:'2027-02-18',waterStation:'Aare'}
   const svg=widgetMarkup(s,fields,now)
   assert.doesNotMatch(svg,/NaN|Infinity|undefined|Abruf wird wiederholt/)
   assert.equal(svg.match(/<svg x=/g).length,n)
   if(n===4||i%3===0){
    page.fill(0x11)
    await paint(page,svg)
    assert.ok(valid(page,frameSize))
    const actual=displayLayout(s)
    const w=actual==='bottom'?800:600,h=actual==='right'?480:actual==='both'?360:384
    for(let y=0;y<h;y++)assert.ok(page.subarray(y*400,y*400+w/2).every(b=>b===0x11))
   }
  }
 }
})
