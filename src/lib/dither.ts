import {aitjcizeSpectra6Palette,ditherImage} from 'epdoptimize'
import {codes,colorNumber,ink,plot} from './panel.ts'
// Working colours for error diffusion. The preview still uses the panel measurements.
const targets={black:'#161616',white:'#ffffff',blue:'#284fb6',green:'#46a23c',red:'#c03932',yellow:'#ffd526'}
const indices={black:0,white:1,yellow:2,red:3,blue:5,green:6}
const color=aitjcizeSpectra6Palette.map(p=>({...p,color:targets[p.name as keyof typeof targets]}))
const mono=aitjcizeSpectra6Palette.slice(0,2)
const palette=new Map([...color,...mono].map(p=>[parseInt(p.color.slice(1),16),indices[p.name as keyof typeof indices]]))
const exact=new Map(ink.map((hex,id)=>[parseInt(hex.slice(1),16),codes[id]+1]))
export async function dither(width:number,height:number,data:Uint8ClampedArray,mode:'photo'|'sticker'|'mono'='photo'){
 if(data.length!==width*height*4||width%2)throw new Error('Ungültiges Bildformat')
 // Preserve the paper around drawings. Error diffusion otherwise adds coloured dots to near-white margins.
 const sticker=mode==='sticker',monochrome=mode==='mono'
 const fixed=new Uint8Array(width*height)
 for(let i=0;i<data.length;i+=4){
  const lo=Math.min(data[i],data[i+1],data[i+2])
  const hi=Math.max(data[i],data[i+1],data[i+2])
  if(lo>=249||sticker&&lo>=210&&hi>=237&&hi-lo<=35){
   fixed[i/4]=2
   data[i]=data[i+1]=data[i+2]=255
  }else if(!monochrome)fixed[i/4]=exact.get(colorNumber(data,i))||0
 }
 let result=data
 const canvas={width,height,getContext:()=>({
  getImageData:()=>({data,width,height}),
  putImageData:(image:{data:Uint8ClampedArray})=>{result=image.data}
 })}
 await ditherImage(canvas,canvas,{palette:monochrome?mono:color,processingPreset:'balanced',
  colorMatching:sticker?'rgb':'lab',
  toneMapping:monochrome?undefined:sticker?{mode:'contrast',saturation:.245,contrast:.17,exposure:-.1}:
   {mode:'contrast',saturation:.17,contrast:.15,exposure:-.06},
  ditheringType:'errorDiffusion',errorDiffusionMatrix:'floydSteinberg',serpentine:true,processingEngine:'js',adjustmentEngine:'js'})
 const out=new Uint8Array(width*height/2)
 for(let i=0;i<result.length;i+=4){
  const v=palette.get(colorNumber(result,i))
  if(v===undefined)throw new Error('Unbekannte Displayfarbe')
  plot(out,i/4,fixed[i/4]?fixed[i/4]-1:v)
 }
 return out
}
