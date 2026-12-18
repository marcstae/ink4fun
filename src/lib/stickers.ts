import {request,uid} from './client.ts'
import {clamp,type Sheet,type Sticker} from './drawing.ts'

const decoded=new WeakMap<ArrayBuffer,HTMLImageElement>()
export async function loadSticker(bytes:ArrayBuffer){
 const ready=decoded.get(bytes)
 if(ready)return ready
 const url=URL.createObjectURL(new Blob([bytes],{type:new Uint8Array(bytes)[0]===0x52?'image/webp':'image/png'}))
 try{
  const img=new Image()
  img.src=url
  await img.decode()
  decoded.set(bytes,img)
  return img
 }finally{URL.revokeObjectURL(url)}
}
export async function addSticker(sheet:Sheet,id:string,title:string){
 const image=await (await request('image/'+id+'?format=sticker')).arrayBuffer()
 const img=await loadSticker(image)
 const scale=Math.min(306/img.naturalWidth,248/img.naturalHeight)
 const n=sheet.stickers.length
 const x=n?([590,202,500,300][(n-1)%4]):400
 const y=n?([234,220,322,158][(n-1)%4]):240
 const next={image,id:uid(),title,x,y,width:img.naturalWidth*scale,height:img.naturalHeight*scale}
 return {...sheet,stickers:[...sheet.stickers,next]}
}
export function positionSticker(s:Sticker,x:number,y:number,ratio=1):Sticker{
 const longer=Math.max(s.width,s.height)
 const factor=clamp(ratio,40/longer,Math.min(1600/s.width,960/s.height))
 const width=s.width*factor,height=s.height*factor
 return {...s,width,height,x:clamp(x,0,800),y:clamp(y,0,480)}
}
export function replaceSticker(items:Sticker[],s:Sticker){
 return items.map(v=>v.id===s.id?s:v)
}
export function drawStickers(ctx:CanvasRenderingContext2D,items:Sticker[]){
 for(const s of items){
  const img=decoded.get(s.image)
  if(!img)throw new Error('Bitte den Sticker nochmals laden.')
  ctx.drawImage(img,s.x-s.width/2,s.y-s.height/2,s.width,s.height)
 }
}
