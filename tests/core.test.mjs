import {test} from 'node:test'
import assert from 'node:assert/strict'
import {swissTime,resolveLocal,defaults,stickerCatalog} from '../src/lib/model.ts'
import {codes,ink,block,valid,applyInk,plot,unpack,widths,packSize} from '../src/lib/panel.ts'
import {dither} from '../src/lib/dither.ts'
import {assetPath,place,preview,greeting,paint} from '../src/server/render.ts'
import {widgetMarkup} from '../src/server/widgets.ts'
import {settingsOf,verifyOrigin} from '../src/server/security.ts'
import {newsFrom,weatherFrom} from '../src/server/sources.ts'
import {sizeOf,fitView,framePose,heartView} from '../src/lib/drawing.ts'
import {nextCheck} from '../src/server/device.ts'
import {existsSync} from 'node:fs'
import QRCode from 'qrcode'
import {line,width} from '../src/server/typeset.ts'

test('a migrated PWA accepts only matching origin and host on either configured site',t=>{
 const saved={LOVE_ORIGIN:process.env.LOVE_ORIGIN,LOVE_PREVIOUS_ORIGIN:process.env.LOVE_PREVIOUS_ORIGIN}
 t.after(()=>{for(const [k,v] of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v})
 const primary='ink4fun.example.org',previous='old.example.org'
 process.env.LOVE_ORIGIN='https://'+primary
 process.env.LOVE_PREVIOUS_ORIGIN='https://'+previous
 const post=(host,from=host,site='same-origin')=>verifyOrigin(new Request('https://'+host+'/api/settings',{
  method:'POST',headers:{host,origin:'https://'+from,'sec-fetch-site':site}
 }))
 for(const name of [primary,previous]){
  post(name)
  assert.throws(()=>post(name,name,'cross-site'))
  assert.throws(()=>post(name,'other.example.org'))
 }
 assert.throws(()=>post(primary,previous))
 assert.throws(()=>post(previous,primary))
 assert.throws(()=>post('other.example.org'))
 delete process.env.LOVE_PREVIOUS_ORIGIN
 assert.throws(()=>post(previous))
})

test('Swiss wall time omits the spring hour and explicitly represents both autumn times',()=>{
 assert.deepEqual(resolveLocal('2027-03-28T02:15'),[])
 const fold=resolveLocal('2027-10-31T02:15')
 assert.equal(fold.length,2)
 assert.equal(fold[1]-fold[0],3600000)
 for(const t of fold)assert.equal(swissTime(t),'2027-10-31T02:15')
 assert.deepEqual(resolveLocal('2026-02-30T08:00'),[])
 const [day]=resolveLocal('2026-12-24T07:30')
 assert.equal(day,Date.parse('2026-12-24T06:30Z'))
 assert.equal(nextCheck(day,0),1800)
 assert.equal(nextCheck(day,day+59000),59)
 assert.equal(nextCheck(day,day+200),1)
 assert.equal(nextCheck(day-3600000,0),1800)
 assert.equal(nextCheck(day-4*3600000,0),5400)
})
test('battery checks skip 01–05 in Zurich, even with scheduled post and both clock changes',()=>{
 for(const [date,hours] of [['2026-12-23',6],['2027-03-27',5],['2027-10-30',7]]){
  const [now]=resolveLocal(date+'T23:00')
  assert.equal(nextCheck(now,0),hours*3600)
  assert.equal(nextCheck(now,now+7140000),7140)
  assert.equal(nextCheck(now,now+7200000),hours*3600)
  assert.equal(nextCheck(now,now+7200000,false),7200)
  assert.equal(nextCheck(now+7200000,now+7260000),(hours-2)*3600)
  assert.equal(nextCheck(now+7200000,now+7260000,false),60)
  assert.equal(nextCheck(now+3600000*hours,0),7200)
 }
})
test('binary artwork uses three 5:3 rasters and only the six native colour codes',()=>{
 const data=new Uint8Array(packSize)
 assert.equal(packSize,422880)
 assert.deepEqual(widths.map(w=>block(data,w).length),[192000,108000,122880])
 const pixels=new Uint8ClampedArray(24)
 ink.forEach((c,i)=>pixels.set([...c.slice(1).match(/../g).map(k=>parseInt(k,16)),255],i*4))
 const result=new Uint8Array(3)
 applyInk(result,pixels)
 assert.deepEqual([...result],[1,0x32,0x65])
 assert.deepEqual(unpack(result,false),pixels)
 assert.ok(valid(data))
 for(const c of [4,7,8,9,10,11,12,13,14,15]){
  plot(data,1,c);assert.ok(!valid(data));plot(data,1,0)
  plot(data,2,c);assert.ok(!valid(data));plot(data,2,0)
 }
 assert.ok(!valid(data.subarray(1)))
 for(const c of codes){plot(data,110,c);assert.ok(valid(data))}
})
test('no clipping or re-dithering for received line work in any layout',()=>{
 const pack=new Uint8Array(packSize)
 for(const w of widths){
  const b=block(pack,w);b[0]=0x23;b[b.length-1]=0x56
 }
 for(const [mode,x,y,w,h] of [['full',0,0,800,480],['both',0,0,600,360],['right',0,60,600,360],['bottom',80,0,640,384]]){
  const p=place(pack,mode)
  assert.equal(p[(y*800+x)/2],0x23)
  assert.equal(p[((y+h-1)*800+x+w)/2-1],0x56)
  if(mode!=='full')assert.equal(p.at(-1),0x11)
  p.fill(0x11)
  assert.equal(block(pack,w)[0],0x23)
 }
})
test('EPD Optimize preserves white margins, greeting and 28 template paths',async()=>{
 const white=await dither(80,48,new Uint8ClampedArray(80*48*4).fill(254))
 assert.ok(white.every(b=>b===0x11))
 const raster=new Uint8ClampedArray(80*48*4)
 for(let i=0;i<80*48;i++)raster.set([...ink[i%6].slice(1).match(/../g).map(v=>parseInt(v,16)),255],i*4)
 const original=raster.slice()
 assert.deepEqual(unpack(await dither(80,48,raster,'sticker'),false),original)
 assert.equal(stickerCatalog.length,28)
 for(const item of stickerCatalog)assert.ok(existsSync(assetPath(item.id)))
 assert.throws(()=>assetPath('../server.json'))
 const url='https://ink4fun.example.org/'
 const packed=await greeting(url)
 assert.ok(valid(packed,192000))
 const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules
 const unit=Math.floor(224/(qr.size+8)),start=Math.floor(qr.size*unit/2)
 for(let y=-4*unit;y<(qr.size+4)*unit;y++)for(let x=-4*unit;x<(qr.size+4)*unit;x++){
  const i=(211-start+y)*800+658-start+x
  const code=(packed[i>>1]>>(i%2?0:4))&15
  const black=x>=0&&y>=0&&x<qr.size*unit&&y<qr.size*unit&&qr.get(Math.floor(y/unit),Math.floor(x/unit))
  assert.equal(code,black?0:1)
 }
 assert.ok((await preview(packed)).length>5000)
})
test('pixel fonts retain accents and integer placement without compression or stray ink',async()=>{
 const label='Vervollständige',size=width(label,'title')
 assert.equal(width(label.normalize('NFD'),'title'),size)
 const markup=line(6.4,12.1,size,label,'title','lime')
 assert.equal(markup,line(6,12,size+100,label,'title','lime'))
 assert.doesNotMatch(markup,/scale|<text/)
 assert.match(markup,/Vervollständige/)
 assert.match(line(0,0,size-1,label,'title'),/\.\.\./)
 const page=new Uint8Array(192000).fill(0x11)
 await paint(page,markup)
 assert.ok(page.includes(0x66))
 assert.ok(page.every(b=>[0x11,0x16,0x61,0x66].includes(b)))
})
test('phone detail view keeps the entire heart area accessible and image fit retains its aspect ratio',()=>{
 const fit=sizeOf(fitView,390,844)
 assert.equal(fit.unit,390/800)
 const v=sizeOf(heartView(390,520),390,520)
 assert.ok(Math.abs(v.top)<.01)
 assert.ok(Math.abs(v.x-v.halfW-265)<.01)
 for(const [w,h] of [[402,358],[375,228],[740,220],[768,740],[1140,602]]){
  const heart=heartView(w,h),box=sizeOf(heart,w,h)
  assert.ok(heart.zoom>1.35)
  assert.ok(box.left+310*box.unit>=0&&box.left+490*box.unit<=w)
  assert.ok(box.top+10*box.unit>=0&&box.top+184*box.unit<=h)
 }
 const image={naturalWidth:200,naturalHeight:400}
 assert.equal(framePose(image).factor,1.2)
 assert.equal(framePose(image,undefined,true).factor,4)
 const rotated=framePose(image,{turn:90,scale:1,x:10000,y:240})
 assert.equal(rotated.factor,2)
 assert.ok(rotated.pose.x<1200)
})
test('only known widgets, locations, safe links and escaped SVG text',()=>{
 assert.throws(()=>settingsOf({...defaults,latitude:91}))
 assert.throws(()=>settingsOf({...defaults,order:['news','news','wiki','weather']}))
 const xml='<rss><item><title>Test &amp; Text</title><link>https://www.srf.ch/a</link><pubDate>Fri, 18 Dec 2026 08:30:00 GMT</pubDate></item></rss>'
 const date=Date.parse('2026-12-18T09:00:00Z')
 assert.equal(newsFrom(xml,date).title,'Test & Text')
 assert.throws(()=>newsFrom(xml.replace('www.srf.ch','www.srf.ch.invalid'),date))
 assert.throws(()=>newsFrom(xml,date+7*86400000))
 assert.throws(()=>weatherFrom({current:{temperature_2m:null,weather_code:1},daily:{temperature_2m_min:[0],temperature_2m_max:[1,2,3,4]}}))
 const markup=widgetMarkup({...defaults,layout:'both',agenda:true},{agenda:[{day:'Heute',time:'10:00',title:'<svg>A&B'}]},date)
 assert.ok(markup.includes('&lt;svg&gt;A&amp;B'))
})
test('E1002 pastel contrast retains coloured ink, clean sticker margins and monochrome air photos',async()=>{
 async function sample(hex,mode){
  const input=new Uint8ClampedArray(80*48*4)
  const pixel=[...Buffer.from(hex,'hex'),255]
  for(let i=0;i<input.length;i+=4)input.set(pixel,i)
  const frame=await dither(80,48,input,mode)
  const counts=Array(7).fill(0)
  for(const b of frame){counts[b>>4]++;counts[b&15]++}
  assert.ok(valid(frame,80*48/2))
  return counts.map(n=>n/(80*48))
 }
 for(const mode of ['photo','sticker']){
  assert.ok((await sample('b4e68a',mode))[6]>.30)
  const pink=(await sample('f7b4ca',mode))[3]
  const yellow=(await sample('dfae7f',mode))[2]
  assert.ok(mode==='photo'?pink>.28&&pink<.315:pink>.30&&pink<.35)
  assert.ok(yellow>.30&&yellow<.40)
  assert.ok((await sample('98b1d3',mode))[5]>.43)
  assert.ok((await sample('181818',mode))[0]>.90)
 }
 assert.equal((await sample('e3f2d8','sticker'))[1],1)
 assert.ok((await sample('98b1d3','mono')).slice(2).every(n=>n===0))
})
