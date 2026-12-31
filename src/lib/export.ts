import {surface,context,background,drawLines,drawText,hasPhoto,loadFonts,type Images,type Sheet} from './drawing.ts'
import {packSize,valid,block,widths,applyInk,plot} from './panel.ts'
import {request} from './client.ts'
import {drawStickers} from './stickers.ts'

export async function exportPng(sheet:Sheet,images:Images){
 if(sheet.pictures.some(p=>!images.has(p.source)))throw new Error('Das Bild lädt noch.')
 if(sheet.texts.length)await loadFonts()
 const canvas=surface(1600),layer=surface(1600)
 try{
  background(canvas,sheet.pictures,images)
  const ctx=context(canvas)
  drawStickers(ctx,sheet.stickers)
  drawLines(layer,sheet.lines)
  ctx.drawImage(layer,0,0,800,480)
  drawText(ctx,sheet.texts,hasPhoto(sheet))
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob?.size)throw new Error('Die PNG-Datei konnte nicht erstellt werden.')
  return new File([blob],'ink4fun.png',{type:'image/png'})
 }finally{canvas.width=layer.width=0}
}

async function fromImages(sheet:Sheet,images:Images,out:Uint8Array,preserveBase:boolean){
 const pictures=preserveBase?sheet.pictures.slice(1):sheet.pictures
 const worker=new Worker(new URL('./convert.worker.ts',import.meta.url))
 try{
  for(const w of widths){
   const canvas=surface(w)
   const ctx=context(canvas)
   background(canvas,pictures,images,preserveBase)
   drawStickers(ctx,sheet.stickers)
   // Preserve an already dithered postcard outside the added photos and stickers.
   const mask=preserveBase?ctx.getImageData(0,0,w,canvas.height).data:null
   ctx.globalCompositeOperation='destination-over'
   ctx.fillStyle='white';ctx.fillRect(0,0,800,480)
   const {data}=ctx.getImageData(0,0,w,canvas.height)
   const converted=await new Promise<Uint8Array>((resolve,reject)=>{
    const error=()=>reject(new Error('Foto konnte nicht umgewandelt werden.'))
    const timer=setTimeout(error,30000)
    worker.onerror=()=>{clearTimeout(timer);error()}
    worker.onmessage=({data})=>{clearTimeout(timer);if(data)resolve(data);else error()}
    worker.postMessage({w,pixels:data,sticker:!pictures.length},[data.buffer])
   })
   const target=block(out,w)
   if(!mask)target.set(converted)
   else for(let i=0;i<target.length*2;i++){
    if(mask[4*i+3]>110)plot(target,i,(converted[i>>1]>>(i%2?0:4))&15)
   }
  }
 }finally{worker.terminate()}
}
export async function exportCard(sheet:Sheet,images:Images){
 if(sheet.pictures.some(p=>!images.has(p.source)))throw new Error('Das Bild lädt noch.')
 await loadFonts()
 let pack=new Uint8Array(packSize).fill(0x11)
 const base=sheet.pictures[0]
 const preserveBase=typeof base?.source==='string'&&!base.pose
 if(preserveBase){
  pack=new Uint8Array(await (await request('image/'+base.source+'?format=pack')).arrayBuffer())
  if(!valid(pack))throw new Error('Das Bild ist unvollständig.')
 }
 if(sheet.pictures.length>(preserveBase?1:0)||sheet.stickers.length)await fromImages(sheet,images,pack,preserveBase)
 for(const w of widths){
  const canvas=surface(w)
  drawLines(canvas,sheet.lines)
  const ctx=context(canvas)
  if(sheet.lines.length&&sheet.texts.length){
   // Keep antialiased letter edges from mixing with a pen stroke underneath.
   applyInk(block(pack,w),ctx.getImageData(0,0,w,canvas.height).data)
   ctx.clearRect(0,0,800,480)
  }
  drawText(ctx,sheet.texts,hasPhoto(sheet))
  applyInk(block(pack,w),ctx.getImageData(0,0,w,canvas.height).data)
 }
 return pack
}
