import {readFile} from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import {check,sha} from './security.ts'

async function load(){
 process.env.ORT_DISABLE_TELEMETRY='1'
 const {Tensor,InferenceSession}=await import('onnxruntime-node')
 const weights=await readFile(path.resolve('models/u2netp.onnx'))
 if(sha(weights)!=='309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8')throw new Error('Modell beschädigt')
 const session=await InferenceSession.create(new Uint8Array(weights),{executionProviders:['cpu'],intraOpNumThreads:2})
 return {session,Tensor}
}
let model:ReturnType<typeof load>|undefined

// U²-NetP expects RGB planes, normalised separately. Only the mask is resized.
export async function foreground(data:Buffer,width:number,height:number){
 const {session,Tensor}=await (model??=load().catch(e=>{model=undefined;throw e}))
 const pixels=await sharp(data,{raw:{width,height,channels:4}}).resize(320,320,{fit:'fill'}).removeAlpha().raw().toBuffer()
 const count=320*320,input=new Float32Array(count*3)
 const mean=[.485,.456,.406],std=[.229,.224,.225]
 for(let i=0;i<count;i++)for(let c=0;c<3;c++)input[c*count+i]=(pixels[3*i+c]/255-mean[c])/std[c]
 const output=session.outputNames[0]
 const prediction=await session.run({[session.inputNames[0]]:new Tensor('float32',input,[1,3,320,320])},[output])
 const scores=prediction[output].data as Float32Array
 let low=1,high=0
 for(const x of scores){low=Math.min(low,x);high=Math.max(high,x)}
 check(high>.45&&high-low>.25,'Kein klarer Vordergrund erkannt. Du kannst das Original behalten.')
 const mask=Buffer.alloc(count)
 for(let i=0;i<count;i++)mask[i]=Math.round(255*Math.min(1,Math.max(0,((scores[i]-low)/(high-low)-.12)/.76)))
 const alpha=await sharp(mask,{raw:{width:320,height:320,channels:1}}).resize(width,height,{fit:'fill'}).greyscale().raw().toBuffer()
 for(let i=0;i<width*height;i++)data[4*i+3]=Math.round(data[4*i+3]*alpha[i]/255)
}
