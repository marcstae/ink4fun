import sharp from 'sharp'
import {line,width} from './typeset.ts'
import QRCode from 'qrcode'
import path from 'node:path'
import {readdirSync} from 'node:fs'
import {dither} from '../lib/dither.ts'
import {widths,unpack,plot,frameSize,block,valid,blockSize} from '../lib/panel.ts'
import profile from '../../pb/pb_hooks/profile.json' with {type:'json'}
import {nameOf,sender,isBuiltIn,type Layout} from '../lib/model.ts'
import {appOrigin,check} from './security.ts'
const base=profile.library==='bibliothek'?path.resolve('output/bibliothek'):path.resolve('output/starter')
const files=readdirSync(base).filter(name=>/^(\d{2})-.*\.(png|webp)$/.test(name))
// Keep original upload IDs usable in saved drafts, but show each sticker only once.
export const includedUploads=new Set(files.filter(name=>/^\d{2}-[a-z0-9]{15}\.webp$/.test(name)).map(name=>name.slice(3,-5)))
export function assetPath(id:string){
 check(isBuiltIn(id))
 const n=id.slice(1).padStart(2,'0')+'-'
 const filename=files.find(name=>name.startsWith(n))
 if(!filename)throw new Error('Sticker fehlt')
 return path.join(base,filename)
}
const packs=new Map<string,Promise<Uint8Array>>()
export function assetPack(id:string){
 if(!packs.has(id)){
  packs.set(id,imagePack(assetPath(id)).catch(e=>{packs.delete(id);throw e}))
 }
 return packs.get(id)!
}
export async function imagePack(source:string|Buffer){
 const parts=[]
 for(const width of widths){
  const height=width*3/5
  const pixels=await sharp(source).resize(width,height,{fit:'contain',background:'white'}).flatten({background:'white'}).ensureAlpha().raw().toBuffer()
  parts.push(await dither(width,height,new Uint8ClampedArray(pixels),'sticker'))
 }
 return new Uint8Array(Buffer.concat(parts))
}
export async function preview(frame:Uint8Array,thumb=false,paper=false){
 const pixels=unpack(frame,paper)
 let surface=sharp(pixels,{raw:{width:800,height:480,channels:4}})
 if(thumb)surface=surface.resize(360,216)
 return surface.png().toBuffer()
}
export function blit(page:Uint8Array,source:Uint8Array,x:number,y:number,w:number,h:number){
 if(x%2||w%2||w*h/2!==source.length||x<0||y<0||x+w>800||y+h>480)throw new Error('Ausschnitt ungültig')
 for(let i=0;i<h;i++)page.set(source.subarray(i*w/2,(i+1)*w/2),((i+y)*800+x)/2)
}
export async function paint(page:Uint8Array,markup:string){
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="480">'+markup+'</svg>'
 const pixels=await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer()
 for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]>=110){
  const red=pixels[i]>=128,green=pixels[i+1]>=128,blue=pixels[i+2]>=128
  plot(page,i/4,red&&green&&blue?1:red&&green?2:red?3:blue?5:green?6:0)
 }
}
export function place(packed:Uint8Array,layout:Layout){
 if(!valid(packed))throw new Error('Beschädigtes Bildpaket')
 if(layout==='full')return new Uint8Array(block(packed,800))
 const page=new Uint8Array(frameSize).fill(0x11)
 const w=layout==='bottom'?640:600
 blit(page,block(packed,w),layout==='bottom'?80:0,layout==='right'?60:0,w,w*3/5)
 return page
}
export async function greeting(url:string):Promise<Uint8Array>{
 const page=new Uint8Array(frameSize).fill(0x11)
 const w=526,h=316
 const pixels=await sharp(assetPath('m24')).resize(w,h,{fit:'contain',background:'white'}).flatten({background:'white'}).ensureAlpha().raw().toBuffer()
 blit(page,await dither(w,h,new Uint8ClampedArray(pixels),'sticker'),18,54,w,h)
 const title='Töörlii Nummer 24'
 const start=Math.round(281-(width(title,'greeting')+48)/2)
 const heart='<path transform="translate('+(start+width(title,'greeting')+14)+' 44)" fill="red" d="M17 28C13 24 0 16 0 9C0 0 11 -4 17 5C23 -4 34 0 34 9C34 16 21 24 17 28Z"/>'
 const heading=line(start,45,440,title,'greeting')+heart
 const signature=line(281,426,450,'Made with love by '+nameOf(sender),'signature','black','middle')
 const prompt=line(658,329,240,'Vervollständige','title','black','middle')+line(658,357,240,'die Zeichnung.','title','black','middle')
 await paint(page,heading+signature+prompt)
 const qr=QRCode.create(url,{errorCorrectionLevel:'M'}).modules
 const unit=Math.floor(224/(qr.size+8))
 check(unit>=4,'Adresse zu lang für den QR-Code.')
 const left=658-Math.floor(qr.size*unit/2),top=211-Math.floor(qr.size*unit/2)
 for(let y=0;y<qr.size*unit;y++)for(let x=0;x<qr.size*unit;x++){
   if(qr.get(Math.floor(y/unit),Math.floor(x/unit)))plot(page,(y+top)*800+x+left,0)
 }
 return page
}
let start:Promise<Uint8Array>|undefined
export const welcome=()=>start??=greeting(appOrigin()+'/')
export function decodePack(data:string){
 const pack=Buffer.from(data,'base64')
 if(!valid(pack))throw new Error('Bildpaket ist fehlerhaft')
 return new Uint8Array(pack)
}
