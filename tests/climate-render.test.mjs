import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,widgets} from '../src/lib/model.ts'
import {roomClimate} from '../src/lib/climate.ts'
import {valid,frameSize} from '../src/lib/panel.ts'
import {paint} from '../src/server/render.ts'
import {badge} from '../src/server/section.ts'
import {widgetSlots,widgetMarkup} from '../src/server/widgets.ts'
import {climateBox} from '../src/server/climate-tile.ts'
import {weatherBox} from '../src/server/weather.ts'
import {airScreen,airMarkup} from '../src/server/air-screen.ts'

const at=Date.parse('2026-12-21T10:15Z')
const reading=(temperature,humidity)=>({at,temperature,humidity})
const settings=(...order)=>({...defaults,layout:'both',order,...Object.fromEntries(order.map(k=>[k,true]))})
const slot=(...order)=>widgetSlots(settings(...order)).find(r=>r.kind==='climate')
const formats=[slot('climate'),slot('climate','weather'),slot('weather','snow','climate'),slot('weather','snow','ski','climate')]

test('coach fits 800 × 480 in all three colours, with sparse history and negative forecast values',async()=>{
 const hour=3600000
 for(const [t,rh,out,colour] of [[22,65,17,'blue'],[22,72,-9,'red'],[28,45,19,'lime'],[60,100,-40,'red'],[26,0,-30,'lime']]){
  const c=roomClimate(reading(t,rh),{...reading(out,0),precipitation:.8},at)
  for(const hours of [[],[0,1,2,6,9,12]]){
   const past=hours.toReversed().map(i=>({...reading(t,rh),at:at-i*hour}))
   const forecast=hours.map(i=>({temperature:out,at:at+i*hour}))
   const markup=airMarkup(c,c.advice,past,forecast,at)
   assert.doesNotMatch(markup,/NaN|Infinity|undefined|\.\.\.<\/title>/)
   assert.match(markup,/Jetzt lüften/)
   assert.ok(markup.startsWith('<path fill="'+colour+'"'))
   const graph=markup.match(/stroke-width="4"/g)||[]
   assert.equal(graph.length,hours.length?2:0,'no line across a data gap')
   const image=await airScreen(c,c.advice,past,forecast,at)
   assert.ok(valid(image,frameSize))
  }
 }
})

// Render without the usual clip. One stray pixel in the margin is a regression.
async function raster(body,w,h){
 assert.doesNotMatch(body,/NaN|undefined|Infinity|\.\.\.<\/title>/)
 const page=new Uint8Array(frameSize).fill(0x11)
 await paint(page,'<g transform="translate(12 12)">'+body+'</g>')
 assert.ok(valid(page,frameSize))
 const colours=new Set()
 for(let i=0;i<page.length;i++){
  if(page[i]===0x11)continue
  const x=i*2%800-12,y=Math.floor(i/400)-12
  assert.ok(x>=0&&x<w&&y>=0&&y<h,`${x},${y} outside ${w} × ${h}`)
  colours.add(page[i]>>4);colours.add(page[i]&15)
 }
 return colours
}

test('native climate type and marks fit all four actual slots, even at the physical limits',async()=>{
 assert.deepEqual(formats.map(s=>[s.w,s.h]),[[800,96],[200,240],[600,120],[300,120]])
 for(const [t,h,ot,oh,rain=0,coach=true,elapsed=0] of [
  [],[0,0],[-40,100,60,0],[60,0.1,-40,0],[-39.9,0.1,-40,100],
  [22.4,65.5,4.5,80],[21,49,20,50],[28,43,19,44],[25,99.9,21,38,1],[26,74,28,95],
  [30,99.9,21,60],[25,65.1,4,80,0,false],[23,80,9,80,0,true,3600001]
 ]){
  const c=roomClimate(reading(t,h),{...reading(ot,oh),precipitation:rain},at+elapsed,coach)
  for(const f of formats){
   const w=f.w-24,height=f.h-24
   const body=climateBox(c,w,height,coach)
   const inks=await raster(body,w,height)
   for(const code of [0,3,5,6])assert.ok(inks.has(code))
   assert.match(body,/<title>Raumklima<\/title>/)
   if(!c)assert.match(body,/Noch keine Messung/)
   else{
    assert.ok(body.includes(t.toFixed(1)+' °C')&&body.includes(h+' %'))
    if(c.stale)assert.ok(body.includes('21.12. · 11:15')&&!body.includes('stosslüften'))
    assert.equal(body,climateBox(c,w,height,false))
    assert.doesNotMatch(body,/lüften|Aussen|Niederschlag|Noch feucht|Noch warm/i)
    if(!c.stale)assert.match(body,/Taupunkt/)
   }
  }
 }
})

test('a small follow-up after a confirmed tip keeps the readings in every slot',async()=>{
 for(const [t,rh,out,kind,label] of [[22,72,5,'dry','Noch feucht'],[27,45,17,'cool','Noch warm'],[22,50,-8,'dry','Lüften hilft']]){
  const climate={...roomClimate(reading(t,rh),reading(out,40),at),followUp:kind}
  assert.equal(climate.advice.kind,kind)
  for(const keys of [['climate'],['weather','climate'],['weather','air','climate'],['agenda','ski','weather','climate']]){
   const s={...settings(...keys),pinned:['climate']}
   const {w,h}=slot(...keys)
   const svg=climateBox(climate,w-24,h-24,true)
   assert.ok(svg.includes(label)&&svg.includes('Taupunkt')&&svg.includes(rh+' %'))
   assert.doesNotMatch(svg,/Min\.|querlüften|Aussen|Niederschlag/i)
   await raster(svg,w-24,h-24)
   assert.ok(widgetMarkup(s,{climate},at).includes(label))
   assert.ok(!widgetMarkup({...s,climateCoach:false},{climate},at).includes(label))
   for(const patch of [{stale:true},{advice:null},{advice:{...climate.advice,tail:true}},{followUp:kind==='cool'?'dry':'cool'}])
    assert.ok(!climateBox({...climate,...patch},w-24,h-24,true).includes(label))
  }
 }
})

test('each native badge has one pigment and negative space, weather details survive small and large slots',async()=>{
 const icons=new Set()
 for(const k of widgets){
  const mark=badge(k)
  icons.add(mark)
  const inks=await raster(mark,24,24)
  assert.ok(inks.has(1)&&inks.size===2&&!inks.has(0),k)
 }
 assert.equal(icons.size,widgets.length)
 for(const code of [0,1,2,3,45,61,71,95]){
  const days=[21,22,23,24].map(day=>({date:'2026-12-'+day,min:0,max:8,rain:26,code}))
  const weather={code,days,time:'11:15',degrees:7,feels:4,wind:14,state:'Bedeckt'}
  for(const [w,h] of [[176,456],[176,216],[276,96],[576,96]]){
   const body=weatherBox({...weather,night:h===456},'Beispiel',w,h)
   const inks=await raster(body,w,h)
   assert.ok(inks.has(5)&&inks.has(0))
   if(w!==276)assert.ok(inks.has(3))
   if(code<=2||code===95)assert.ok(inks.has(2))
  }
 }
})
