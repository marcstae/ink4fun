import {test} from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {defaults} from '../src/lib/model.ts'
import {frameSize} from '../src/lib/panel.ts'
import {nasaFrom,photoForPanel} from '../src/server/daily.ts'
import {animal} from '../src/server/moments.ts'
import {photoBox} from '../src/server/pictures.ts'
import {paint} from '../src/server/render.ts'
import {peakFor,widgetPlan} from '../src/server/sources.ts'
import {detailTile} from '../src/server/tiles.ts'
import {tripFor} from '../src/server/trips.ts'
import {widgetMarkup} from '../src/server/widgets.ts'

const article=(date,media='')=>'smd-embed-post__heading<h2>Stars</h2>'+media+
 '<img src="https://assets.science.nasa.gov/stars.jpg"><th>Date:</th><td>'+date+'</td></table>'

test('Zurich midnight on leap day advances the trip, summit and countdown even without photos',async t=>{
 t.mock.method(globalThis,'fetch',async url=>new Response(url.startsWith('https://science.nasa.gov/')?article('February 28, 2028'):'broken image'))
 const s={...defaults,layout:'right',air:true,apod:true,trip:true,peak:true,countdown:true,event:'Ferien',eventDate:'2028-02-29'}
 const show=async time=>{
  const now=Date.parse(time)
  const {settings,fields}=await widgetPlan(s,'',now,true)
  assert.deepEqual(settings.order,['peak','countdown','trip'])
  return {peak:fields.peak.title,trip:fields.trip.title,svg:widgetMarkup(settings,fields,now)}
 }
 const before=await show('2028-02-28T22:59Z'),after=await show('2028-02-28T23:00Z')
 assert.notEqual(before.peak,after.peak)
 assert.notEqual(before.trip,after.trip)
 assert.match(before.svg,/1 Tag</)
 assert.match(after.svg,/Heute</)
})

test('animal illustrations switch between rain and snow with the weather widget',()=>{
 const art=code=>animal(defaults,'2028-02-29',code,176,216).weather
 for(const code of [68,69,71,77,85,86])assert.equal(art(code),'snow',String(code))
 for(const code of [67,80,82,95])assert.equal(art(code),'rain',String(code))
})

test('umlauts and eastern summit markers fit before clipping the bottom strip',async()=>{
 const s={...defaults,event:'Über Weihnachten im Berner Oberland mit Freunden',eventDate:'2099-09-30'}
 const fields={trip:tripFor('2028-03-18'),peak:peakFor('2028-06-14',s)}
 for(const kind of ['countdown','trip','peak'])for(const [w,h] of [[276,96],[576,96],[776,72]]){
  const page=new Uint8Array(frameSize).fill(0x11)
  const svg=detailTile(kind,w,h,fields,s,Date.UTC(2028,0,7))
  await paint(page,'<g transform="translate(8 8)">'+svg+'</g>')
  assert.ok(page.every((b,i)=>b===0x11||i>=8*400&&i<(8+h)*400&&i%400>=4&&i%400<4+w/2),kind+' '+w)
 }
})

test('NASA skips video thumbnails and rejects impossible publication dates',()=>{
 const story=nasaFrom(article('February 29, 2028','<video></video>'),'2028-02-29')
 assert.ok(story.video)
 assert.equal(story.src,'')
 assert.throws(()=>nasaFrom(article('February 29, 2027'),'2027-03-01'))
})

test('the aspect limit uses the oriented photo before rounding to a thumbnail',async()=>{
 const photo=async height=>photoForPanel(await sharp(Buffer.from('<svg width="100" height="'+height+'"><rect width="50" height="100%" fill="white"/></svg>'))
  .withMetadata({orientation:6}).jpeg().toBuffer())
 assert.equal((await photo(250)).aspect,2.5)
 assert.equal((await photo(251)).picture,undefined)
})

test('the longest swisstopo scale bar stays clear of the caption',async()=>{
 const air={date:'1946',title:'Schloss Chillon · VD',centre:{e:2560715,n:1140455,span:300}}
 const page=new Uint8Array(frameSize).fill(0x11)
 const svg=photoBox(air,0,0,176,456,[])
 assert.match(svg,/100 m/)
 assert.match(svg,/Luftbild von 1946/)
 await paint(page,svg)
 // Keep a gutter at x=110..113 before the 59-pixel scale at x=116.
 for(let y=438;y<456;y++)assert.deepEqual([...page.subarray(y*400+55,y*400+57)],[0x11,0x11])
})
