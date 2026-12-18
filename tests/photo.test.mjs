import {test} from 'node:test'
import assert from 'node:assert/strict'
import {photoFormat,rawPreview,photoBlob} from '../src/lib/photo.ts'

const kind=(name,tag='',type='')=>photoFormat({name,type},Buffer.from(tag,'latin1'))
test('prefer file signatures to unreliable picker extensions and MIME types',()=>{
 assert.equal(kind('unbekannt','\xff\x0a'),'jxl')
 assert.equal(kind('photo.raw','\0\0\0\x0cJXL \r\n\x87\n'),'jxl')
 assert.equal(kind('upload','\0\0\0\x20ftypheic'),'heic')
 assert.equal(kind('upload','\0\0\0\x20ftypavifmif1'),'other')
 assert.equal(kind('image.DNG','\xff\xd8\xff'),'jpeg')
 assert.equal(kind('upload','MM\0*'),'raw')
 assert.equal(kind('photo.CR3'), 'raw')
 assert.equal(kind('unbekannt','','image/x-adobe-dng'),'raw')
 assert.throws(()=>kind('photo.jpg','<svg>'))
})
test('accept one bounded high-resolution JPEG strip in little- and big-endian DNGs',()=>{
 for(const le of [true,false]){
  const bytes=new Uint8Array(81).subarray(3)
  const view=new DataView(bytes.buffer,bytes.byteOffset)
  view.setUint16(0,le?0x4949:0x4d4d)
  view.setUint16(2,42,le);view.setUint32(4,8,le)
  const tags=[[256,4032],[257,3024],[259,7],[273,2000],[279,9000]]
  view.setUint16(8,tags.length,le)
  tags.forEach(([tag,value],i)=>{
   const offset=10+12*i
   view.setUint16(offset,tag,le);view.setUint16(offset+2,tag===259?3:4,le)
   view.setUint32(offset+4,1,le)
   if(tag===259)view.setUint16(offset+8,value,le)
   else view.setUint32(offset+8,value,le)
  })
  assert.deepEqual(rawPreview(bytes,11000),{start:2000,length:9000})
  assert.equal(rawPreview(bytes,10999),undefined)
  for(let n=0;n<70;n++)assert.equal(rawPreview(bytes.subarray(0,n),30000),undefined)
  view.setUint32(10+3*12+4,2,le)
  assert.equal(rawPreview(bytes,30000),undefined)
  view.setUint32(4,0xfffffff0,le)
  assert.equal(rawPreview(bytes,30000),undefined)
 }
})
test('reject huge photos before decoding or uploading',async()=>{
 for(const [name,limit] of [['Test.DNG',128],['test.HEIC',40],['test.JXL',40]]){
  const source={name,type:'',size:limit*1024*1024+1,slice:()=>new Blob()}
  await assert.rejects(photoBlob(source),new RegExp(limit+' MB'))
 }
})
