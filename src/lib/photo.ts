const rawFormats=['dng','raw','arw','cr2','cr3','nef','nrw','orf','raf','rw2','pef','srw']
export const photoTypes=['image/*',...['heic','heif','jxl',...rawFormats].map(x=>'.'+x)].join(',')

export function photoFormat(file:Pick<File,'name'|'type'>,head:Uint8Array){
 const tag=String.fromCharCode(...head.subarray(0,64))
 if(tag.startsWith('\xff\xd8\xff'))return 'jpeg'
 if(/^\x89PNG|^GIF8|^RIFF....WEBP|^BM/.test(tag))return 'other'
 if(tag.startsWith('\xff\x0a')||tag.startsWith('\0\0\0\x0cJXL \r\n\x87\n'))return 'jxl'
 if(tag.slice(4,8)==='ftyp'&&/heic|heix|hevc|hevx|mif1|msf1/.test(tag)&&!tag.includes('avif'))return 'heic'
 const ext=file.name.split('.').pop()!.toLowerCase()
 if(rawFormats.includes(ext)||/dng|camera-raw|x-.*raw/.test(file.type)||/^(II\*\x00|MM\x00\*)/.test(tag))return 'raw'
 if(ext==='jxl'||file.type==='image/jxl')return 'jxl'
 if(/^hei[cf]$/.test(ext)||/^image\/hei[cf]/.test(file.type))return 'heic'
 if(/svg/i.test(file.type)||ext==='svg'||/^\s*<(?:svg|\?xml)/i.test(tag))throw new Error('Bitte ein Foto auswählen.')
 return 'other'
}

// Apple ProRAW stores a rendered JPEG in the first TIFF directory, even for JPEG XL sensor data.
export function rawPreview(head:Uint8Array,size:number){
 const view=new DataView(head.buffer,head.byteOffset,head.length)
 if(head.length<10)return
 const le=view.getUint16(0)===0x4949
 if((!le&&view.getUint16(0)!==0x4d4d)||view.getUint16(2,le)!==42)return
 const dir=view.getUint32(4,le)
 if(dir+2>head.length)return
 const end=dir+2+12*view.getUint16(dir,le)
 if(end>head.length)return
 const tags=new Map<number,number>()
 for(let i=dir+2;i<end;i+=12){
  const type=view.getUint16(i+2,le)
  if(view.getUint32(i+4,le)===1&&(type===3||type===4))tags.set(view.getUint16(i,le),type===3?view.getUint16(i+8,le):view.getUint32(i+8,le))
 }
 const start=tags.get(273),length=tags.get(279)
 if(tags.get(259)===7&&start&&length&&start+length<=size&&Math.max(tags.get(256)||0,tags.get(257)||0)>=800)return {start,length}
}
export async function nativeImage(source:Blob|string|ArrayBuffer){
 const url=typeof source==='string'?source:URL.createObjectURL(source instanceof Blob?source:new Blob([source],{type:'image/jpeg'}))
 try{
  const img=new Image()
  img.src=url;await img.decode()
  return img
 }finally{if(typeof source!=='string')URL.revokeObjectURL(url)}
}
async function decode(file:File,head:Uint8Array,format:string){
 if(format==='raw'){
  const jpeg=rawPreview(head,file.size)
  if(jpeg){
   const img=await nativeImage(file.slice(jpeg.start,jpeg.start+jpeg.length,'image/jpeg')).catch(()=>null)
   if(img)return img
  }
 }
 const img=await nativeImage(file).catch(()=>null)
 if(img&&(format!=='raw'||Math.max(img.width,img.height)>=800))return img
 if(!['raw','jxl','heic'].includes(format))throw new Error()
 const worker=new Worker(new URL(/* webpackChunkName: "photo-decoder" */ './photo.worker.ts',import.meta.url))
 let timer:number|undefined
 try{
  const bytes=await file.arrayBuffer()
  return await new Promise<ImageBitmap>((resolve,reject)=>{
   timer=window.setTimeout(reject,45000)
   worker.onerror=worker.onmessageerror=reject
   worker.onmessage=({data})=>data?resolve(data):reject()
   worker.postMessage({format,bytes},[bytes])
  })
 }finally{clearTimeout(timer);worker.terminate()}
}
export async function photoBlob(file:File,sticker=false){
 const head=new Uint8Array(await file.slice(0,65536).arrayBuffer())
 const format=photoFormat(file,head)
 const limit=format==='raw'?128:40
 if(!file.size||file.size>limit*1024*1024)throw new Error('Bitte ein Foto mit höchstens '+limit+' MB wählen.')
 let img:ImageBitmap|HTMLImageElement|undefined
 try{
  img=await decode(file,head,format)
  let scale=Math.min(1,(sticker?4096:2560)/Math.max(img.width,img.height))
  const canvas=document.createElement('canvas')
  // Drawing to a fresh canvas applies camera orientation and discards EXIF data before upload.
  const transparent=sticker&&(format==='other'||format==='jxl')
  while(true){
   canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
   const ctx=canvas.getContext('2d')!
   if(!transparent){ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)}
   ctx.drawImage(img,0,0,canvas.width,canvas.height)
   const photo=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(),transparent?'image/png':'image/jpeg',.96))
   canvas.width=canvas.height=1
   if(!sticker||photo.size<=8388608)return photo
   scale*=Math.min(.85,Math.sqrt(8000000/photo.size))
  }
 }catch{
  throw new Error(format==='raw'?'Dieses RAW lässt sich hier nicht entwickeln. Bitte aus «Fotos» als JPEG exportieren.':'Dieses Foto lässt sich nicht öffnen. Bitte das Original oder eine JPEG-Kopie wählen.')
 }finally{if(img&&'close' in img)img.close()}
}
export async function importPhoto(file:File){
 // WebKit's ephemeral IndexedDB can store bytes but rejects Blob and File objects.
 return (await photoBlob(file)).arrayBuffer()
}
