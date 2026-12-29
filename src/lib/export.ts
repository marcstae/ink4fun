import {surface,context,background,drawLines,drawText,loadFonts,type Sheet} from './drawing.ts'
import {packSize,valid,block,widths,applyInk,plot} from './panel.ts'
import {request} from './client.ts'
import {drawStickers} from './stickers.ts'

export async function exportPng(sheet:Sheet,img?:HTMLImageElement){
 if(sheet.base&&!img?.naturalWidth)throw new Error('Das Bild lädt noch.')
 if(sheet.texts.length)await loadFonts()
 const canvas=surface(1600),layer=surface(1600)
 try{
  background(canvas,img,sheet.base?.pose)
  const ctx=context(canvas)
  drawStickers(ctx,sheet.stickers)
  drawLines(layer,sheet.lines)
  ctx.drawImage(layer,0,0,800,480)
  drawText(ctx,sheet.texts,!!sheet.base?.photo)
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob?.size)throw new Error('Die PNG-Datei konnte nicht erstellt werden.')
  return new File([blob],'ink4fun.png',{type:'image/png'})
 }finally{canvas.width=layer.width=0}
}

async function fromImages(img:HTMLImageElement|undefined,sheet:Sheet,out:Uint8Array){
 const worker=new Worker(new URL('./convert.worker.ts',import.meta.url))
 try{
  for(const w of widths){
   const canvas=surface(w)
   const ctx=context(canvas)
   if(img)background(canvas,img,sheet.base?.pose)
   drawStickers(ctx,sheet.stickers)
   // Preserve an already dithered postcard outside the new stickers.
   const mask=!img&&sheet.base?ctx.getImageData(0,0,w,canvas.height).data:null
   ctx.globalCompositeOperation='destination-over'
   ctx.fillStyle='white';ctx.fillRect(0,0,800,480)
   const {data}=ctx.getImageData(0,0,w,canvas.height)
   const converted=await new Promise<Uint8Array>((resolve,reject)=>{
    const error=()=>reject(new Error('Foto konnte nicht umgewandelt werden.'))
    const timer=setTimeout(error,30000)
    worker.onerror=()=>{clearTimeout(timer);error()}
    worker.onmessage=({data})=>{clearTimeout(timer);if(data)resolve(data);else error()}
    worker.postMessage({w,pixels:data,sticker:!img},[data.buffer])
   })
   const target=block(out,w)
   if(!mask)target.set(converted)
   else for(let i=0;i<target.length*2;i++){
    if(mask[4*i+3]>110)plot(target,i,(converted[i>>1]>>(i%2?0:4))&15)
   }
  }
 }finally{worker.terminate()}
}
export async function exportCard(sheet:Sheet,img?:HTMLImageElement){
 await loadFonts()
 let pack=new Uint8Array(packSize).fill(0x11)
 const base=sheet.base
 if(base?.id&&!base.pose){
  pack=new Uint8Array(await (await request('image/'+base.id+'?format=pack')).arrayBuffer())
  if(!valid(pack))throw new Error('Das Bild ist unvollständig.')
  img=undefined
 }else if(base&&!img?.naturalWidth)throw new Error('Das Bild lädt noch.')
 if(img||sheet.stickers.length)await fromImages(img,sheet,pack)
 for(const w of widths){
  const canvas=surface(w)
  drawLines(canvas,sheet.lines)
  const ctx=context(canvas)
  if(sheet.lines.length&&sheet.texts.length){
   // Keep antialiased letter edges from mixing with a pen stroke underneath.
   applyInk(block(pack,w),ctx.getImageData(0,0,w,canvas.height).data)
   ctx.clearRect(0,0,800,480)
  }
  drawText(ctx,sheet.texts,!!base?.photo)
  applyInk(block(pack,w),ctx.getImageData(0,0,w,canvas.height).data)
 }
 return pack
}
