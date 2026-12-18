import {dither} from './dither.ts'
self.onmessage=async(event:MessageEvent<{w:number;pixels:Uint8ClampedArray;sticker:boolean}>)=>{
 try{
  const {w,pixels,sticker}=event.data
  const bytes=await dither(w,w*3/5,pixels,sticker?'sticker':'photo')
  self.postMessage(bytes,{transfer:[bytes.buffer]})
 }catch{self.postMessage(null)}
}
