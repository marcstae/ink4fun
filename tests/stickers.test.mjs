import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import sharp from 'sharp'
import {stickerPng,uploadedSticker} from '../src/server/sticker.ts'
import {assetPath} from '../src/server/render.ts'
import {positionSticker,replaceSticker} from '../src/lib/stickers.ts'
import {categories,categoryKey,stickerCatalog} from '../src/lib/model.ts'

test('shared categories are consistent across both authors, casing and spacing',()=>{
 const c=categories([{kind:'post',category:'Test'},{kind:'motif',category:'Tiere'},{kind:'motif',category:'Witze'},{kind:'motif',category:' wITZE '}])
 assert.equal(c.filter(s=>categoryKey(s)==='witze').length,1)
 assert.equal(c.filter(s=>s==='Tiere').length,1)
 assert.ok(!c.includes('Test'))
})
test('original IDs keep their stickers when sorted by occasion',()=>{
 assert.ok(stickerCatalog.every(m=>m.title&&m.category&&m.id==='m'+m.idx))
 for(const n of [2,9,20,21,24])assert.equal(stickerCatalog[n-1].category,'Liebe')
 assert.equal(stickerCatalog[3].title,'Snack')
 assert.equal(stickerCatalog[8].title,'Entenherz')
 assert.deepEqual(stickerCatalog.map(m=>m.idx),Array.from({length:stickerCatalog.length},(_,i)=>i+1))
})
test('camera originals keep their size, orientation and alpha without EXIF',async()=>{
 const photo=await sharp(assetPath('m7')).resize(360,280,{fit:'fill'}).withMetadata({orientation:6}).png().toBuffer()
 const result=await uploadedSticker(photo.toString('base64'))
 const meta=await sharp(result).metadata()
 assert.deepEqual([meta.format,meta.width,meta.height,meta.exif],['webp',280,360,undefined])
 const padded=await sharp({create:{width:150,height:47,channels:4,background:'#66ccff00'}})
  .composite([{input:{create:{width:24,height:31,channels:4,background:'#00aa337f'}}}]).png().toBuffer()
 for(const cut of [true,false]){
  const img=sharp(await uploadedSticker(padded.toString('base64'),cut))
  const {width,height,hasAlpha}=await img.metadata()
  assert.deepEqual([width,height,hasAlpha],cut?[24,31,true]:[150,47,true])
  assert.equal((await img.raw().toBuffer())[3],cut?127:0)
 }
})
// Use a closed white area independent of the installation's sticker artwork.
const outline=()=>sharp({create:{width:280,height:280,channels:3,background:'white'}})
 .composite([{input:Buffer.from('<svg width="280" height="280"><circle cx="140" cy="140" r="106" stroke="black" stroke-width="9" fill="white"/></svg>')}]).png().toBuffer()
test('cutout preserves enclosed white and finds a subject on a complex background',async()=>{
 const scene=await sharp(assetPath('m17')).extend({top:22,bottom:0,left:0,right:0,background:'#87c4df'}).png().toBuffer()
 for(const [i,original] of [await outline(),scene].entries()){
  const {width,height}=await sharp(original).metadata()
  const bytes=await uploadedSticker(original.toString('base64'),true)
  const {info,data}=await sharp(bytes).raw().toBuffer({resolveWithObject:true})
  assert.ok(info.width*info.height<width*height&&info.channels===4)
  let inside=0,empty=0,white=0
  for(let i=0;i<data.length;i+=4){
   if(!data[i+3])empty++
   if(data[i+3]>200){inside++;if(Math.min(data[i],data[i+1],data[i+2])>246)white++}
  }
  assert.ok(inside>5000&&empty>5000)
  if(i===0)assert.ok(white>8000)
 }
})
test('rejects non-images, animated, oversized or invisible uploads',async()=>{
 const png=async(width,background)=>sharp({create:{width,height:2,channels:4,background}}).png().toBuffer()
 const animated=await sharp(Buffer.alloc(24).fill(255,12),{raw:{width:2,height:4,channels:3,pageHeight:2}}).webp({delay:[300,300]}).toBuffer()
 for(const bad of [null,0,'','----',animated.toString('base64'),Buffer.from('<svg/>').toString('base64'),Buffer.from('89504e470d0a1a0a','hex').toString('base64'),
  (await png(4097,'red')).toString('base64'),(await png(7,'#0000')).toString('base64')]){
  await assert.rejects(()=>uploadedSticker(bad),e=>e.status===400)
 }
 await assert.rejects(()=>uploadedSticker((Buffer.from('AAAA')).toString('base64')+'!'))
 await assert.rejects(async()=>uploadedSticker((await png(7,'white')).toString('base64'),true),/Original/)
})
test('cropping removes the margin of Snack and leaves enclosed white opaque',async()=>{
 const original=readFileSync(assetPath('m4'))
 const {width,height}=await sharp(original).metadata()
 const snack=await stickerPng(original)
 const meta=await sharp(snack).metadata()
 assert.ok(meta.width<width*.65&&meta.height<height*.9&&meta.hasAlpha)
 assert.equal((await sharp(snack).raw().toBuffer())[3],0)
 const duck=await sharp(await stickerPng(await outline())).raw().toBuffer()
 let white=0,empty=0
 for(let i=0;i<duck.length;i+=4){
  if(!duck[i+3])empty++
  else if(duck[i]>246&&duck[i+1]>246&&duck[i+2]>246)white++
 }
 assert.ok(white>8000&&empty>8000)
 const bg=await sharp(assetPath('m18')).extend({top:4,bottom:4,left:4,right:4,background:'#227799'}).png().toBuffer()
 const photo=await sharp(await stickerPng(bg)).raw().toBuffer()
 assert.ok(photo.every((v,i)=>i%4!==3||v===255))
})
test('stickers preserve aspect ratio, independent poses, and a reachable centre',()=>{
 const a={id:'a',x:100,y:50,width:100,height:150},b={...a,id:'b',x:400}
 const moved=positionSticker(a,-90,3000,2)
 assert.deepEqual([moved.x,moved.y,moved.width,moved.height],[0,480,200,300])
 const next=replaceSticker([a,b],moved)
 assert.ok(next[0]===moved&&next[1]===b)
 assert.equal(positionSticker(b,400,200,0).height,40)
 assert.equal(positionSticker(b,400,200,80).height,960)
})
