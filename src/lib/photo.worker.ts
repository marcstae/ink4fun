async function develop(bytes:ArrayBuffer){
 const {LibRaw}=await import('@colorhythm/libraw-wasm')
 await LibRaw.initialize()
 const raw=new LibRaw()
 try{
  await raw.waitUntilReady()
  raw.open(bytes)
  if(raw.getActiveWidth()*raw.getActiveHeight()>65000000)throw new Error()
  raw.setHalfSize(1);raw.setUseCameraWb(1);raw.setOutputBps(8)
  raw.unpack();raw.dcrawProcess()
  const {data,width,height,bits,colors}=raw.dcrawMakeMemImage()
  if(bits!==8||colors!==3||data.length!==width*height*3)throw new Error()
  const image=new ImageData(width,height)
  for(let i=0,j=0;i<data.length;i+=3,j+=4){
   image.data[j]=data[i];image.data[j+1]=data[i+1];image.data[j+2]=data[i+2];image.data[j+3]=255
  }
  return image
 }finally{raw.dispose()}
}
self.onmessage=async({data:{bytes,format}}:MessageEvent<{bytes:ArrayBuffer;format:string}>)=>{
 try{
  const image=format==='raw'?await develop(bytes):format==='heic'?
   await (await import('@discourse/heic/decode.js')).default(bytes):
   await (await import('@jsquash/jxl/decode.js')).default(bytes)
  const bitmap=await createImageBitmap(image)
  self.postMessage(bitmap,{transfer:[bitmap]})
 }catch{self.postMessage(null)}
}
