import sharp from 'sharp'
import {foreground} from './cutout.ts'
import {check} from './security.ts'

// Only erase background connected to the edges, keeping white inside outlined figures.
function eraseBorder(data:Buffer,w:number,h:number,coloured=false){
 const corners=[0,w-1,w*(h-1),w*h-1]
 const paper=[0,1,2].map(c=>corners.reduce((n,i)=>n+data[i*4+c],0)/4)
 if(!coloured&&paper.some(v=>v<204))return false
 const similar=(i:number)=>paper.every((v,c)=>Math.abs(data[i*4+c]-v)<=24)
 if(!corners.every(similar))return false
 if(coloured){
  let edge=0
  for(let x=0;x<w;x++)edge+=Number(similar(x))+Number(similar(w*(h-1)+x))
  for(let y=0;y<h;y++)edge+=Number(similar(w*y))+Number(similar(w*(y+1)-1))
  if(edge<(w+h)*1.5)return false
 }
 const queue=new Uint32Array(w*h)
 let head=0,tail=0
 function visit(i:number){
  const p=i*4
  if(!data[p+3]||Math.abs(data[p]-paper[0])>25||Math.abs(data[p+1]-paper[1])>25||Math.abs(data[p+2]-paper[2])>25)return
  data[p+3]=0;queue[tail++]=i
 }
 for(let x=0;x<w;x++){visit(x);visit(w*(h-1)+x)}
 for(let y=0;y<h;y++){visit(y*w);visit((y+1)*w-1)}
 while(head<tail){
  const i=queue[head++]
  if(i%w)visit(i-1)
  if(i%w<w-1)visit(i+1)
  if(i>=w)visit(i-w)
  if(i<w*(h-1))visit(i+w)
 }
 return tail>0
}
function crop(data:Buffer,w:number,h:number){
 let left=w,right=0,top=h,bottom=0
 for(let i=0;i<w*h;i++)if(data[i*4+3]){
  const x=i%w,y=Math.floor(i/w)
  left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)
 }
 if(left>right||top>bottom)return
 return {left,top,width:right-left+1,height:bottom-top+1}
}

export async function stickerPng(source:Buffer){
 const {data,info:{width:w,height:h}}=await sharp(source)
  .resize(1200,960,{fit:'inside',withoutEnlargement:true}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true})
 const raw={width:w,height:h,channels:4 as const}
 if(!eraseBorder(data,w,h))return sharp(data,{raw}).png().toBuffer()
 const box=crop(data,w,h)
 return box?sharp(data,{raw}).extract(box).png().toBuffer():sharp(source).png().toBuffer()
}

const invalid='Bitte ein gültiges Foto oder einen Screenshot auswählen.'
export async function uploadedSticker(value:unknown,cutout=false){
 check(typeof value==='string'&&value.length<=11184812&&value.length%4===0,invalid)
 const src=Buffer.from(value,'base64')
 check(src.length<=8388608&&src.toString('base64')===value,invalid)
 const header=src.toString('hex',0,12)
 check(header.startsWith('ffd8ff')||header.startsWith('89504e470d0a1a0a')||/^52494646.{8}57454250$/.test(header),invalid)
 const image=sharp(src,{limitInputPixels:16*1024*1024,failOn:'warning'})
 const meta=await image.metadata().catch(()=>null)
 check(meta&&meta.width<=4096&&meta.height<=4096&&(meta.pages??1)===1&&['png','jpeg','webp'].includes(meta.format),invalid)
 const decoded=await image.autoOrient().toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true}).catch(()=>null)
 check(decoded,invalid)
 const {data,info:{width,height}}=decoded
 const raw={width,height,channels:4 as const}
 if(cutout){
  const transparent=[0,width-1,width*(height-1),width*height-1].every(i=>data[4*i+3]<10)
  if(!transparent&&!eraseBorder(data,width,height,true))await foreground(data,width,height)
 }
 const box=crop(data,width,height)
 check(box,cutout?'Kein Sticker erkannt. Du kannst das Original behalten.':'Das Bild ist vollständig transparent.')
 const output=sharp(data,{raw})
 if(cutout)output.extract(box)
 // Keep small drawings lossless. Strip metadata including EXIF coordinates on every path.
 const pixels=cutout?box.width*box.height:width*height
 let bytes=await output.webp({quality:94,lossless:pixels<1250000,smartSubsample:true,effort:3}).toBuffer()
 if(bytes.length>4194304)bytes=await output.webp({quality:80,effort:3}).toBuffer()
 check(bytes.length<=4194304,'Dieses Bild ist zu gross. Bitte einen kleineren Ausschnitt wählen.')
 return bytes
}
