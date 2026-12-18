// Panel driver takes the high nibble first. 4 means CLEAN, never use it as blue.
export const codes = [0,1,3,2,6,5] as const
export const ink = ['#161d1a','#ffffff','#d32931','#f6ca35','#228353','#2356ad']
export const swatches = ['Schwarz','Weiss','Rot','Gelb','Grün','Blau']
export const measured = [0x020202,0xbec8c8,0xcdca00,0x871300,0,0x05409e,0x27663c]
export const widths = [800,600,640] as const
export const blockSize = (w:number)=>w*w*3/10
export const frameSize=192000
export const packSize=widths.reduce((sum,w)=>sum+blockSize(w),0)
const allowed = (v:number)=>v<4 || v===5 || v===6
export function valid(bytes:Uint8Array,size=packSize){
 if(bytes.byteLength!==size) return false
 for(const b of bytes) if(!allowed(b>>4)||!allowed(b&15)) return false
 return true
}
export function block(bytes:Uint8Array,w:number){
 let offset=0
 for(const n of widths){
   if(n===w)return bytes.subarray(offset,offset+blockSize(n))
   offset+=blockSize(n)
 }
 throw new Error('Unbekanntes Bildformat')
}
export function unpack(data:Uint8Array, paper=true){
 const colors=paper?measured:[0x161d1a,0xffffff,0xf6ca35,0xd32931,0,0x2356ad,0x228353]
 const out=new Uint8ClampedArray(data.length*8)
 for(let i=0;i<data.length*2;i++){
   const color=colors[(data[i>>1]>>(i%2?0:4))&15]
   out[4*i]=color>>16;out[4*i+1]=(color>>8)&255;out[4*i+2]=color&255;out[4*i+3]=255
 }
 return out
}
export function plot(data:Uint8Array,i:number,value:number){
 const k=i>>1
 data[k]=i%2?((data[k]&240)|value):((data[k]&15)|(value<<4))
}
export const colorNumber=(px:Uint8ClampedArray,i:number)=>(px[i]<<16)|(px[i+1]<<8)|px[i+2]
export function applyInk(data:Uint8Array,pixels:Uint8ClampedArray){
 if(data.length*8!==pixels.length) throw new Error('Falsche Ebenengrösse')
 for(let i=0;i<pixels.length;i+=4){
  if(pixels[i+3]<110)continue
  let best=Infinity,chosen=0
  for(let k=0;k<inkValues.length;k++){
    const c=inkValues[k],d=(pixels[i]-(c>>16))**2+(pixels[i+1]-(c>>8&255))**2+(pixels[i+2]-(c&255))**2
    if(d<best){best=d;chosen=codes[k];if(!best)break}
  }
  plot(data,i/4,chosen)
 }
}
const inkValues=ink.map(x=>parseInt(x.slice(1),16))
