import {aitjcizeSpectra6Palette,ditherImage} from 'epdoptimize'
import {codes,colorNumber,ink,plot} from './panel.ts'
// Working colours for error diffusion. The preview still uses the panel measurements.
const targets={black:'#161616',white:'#ffffff',blue:'#284fb6',green:'#46a23c',red:'#c03932',yellow:'#ffd526'}
const indices={black:0,white:1,yellow:2,red:3,blue:5,green:6}
const color=aitjcizeSpectra6Palette.map(p=>({...p,color:targets[p.name as keyof typeof targets]}))
const mono=aitjcizeSpectra6Palette.slice(0,2)
const palette=new Map([...color,...mono].map(p=>[parseInt(p.color.slice(1),16),indices[p.name as keyof typeof indices]]))
const near=[...Object.values(targets),...ink].map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)))
const exact=new Map(ink.map((hex,id)=>[parseInt(hex.slice(1),16),codes[id]+1]))
// Flat skies can lock the Fan kernel into stripes. Only perturb uniform runs covering at least a quarter row.
function softenBands(data:Uint8ClampedArray,width:number,fixed:Uint8Array){
 let seed=42
 for(let start=0,end=0;start<fixed.length;start=end){
  const i=start*4,rgb=colorNumber(data,i)
  end=start+1
  while(end%width&&colorNumber(data,end*4)===rgb)end++
  if(fixed[start]||end-start<width/4)continue
  // Noise would scatter dots over an area that is practically one ink.
  if(near.some(c=>c.every((v,k)=>Math.abs(v-data[i+k])<=8)))continue
  const amount=Math.min(12,data[i],data[i+1],data[i+2],255-Math.max(data[i],data[i+1],data[i+2]))
  for(let j=i;j<end*4;j+=4){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0
   const offset=(seed/0x80000000-1)*amount
   data[j]+=offset;data[j+1]+=offset;data[j+2]+=offset
  }
 }
}
export async function dither(width:number,height:number,data:Uint8ClampedArray,mode:'photo'|'sticker'|'mono'='photo'){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<=0||height<=0||width%2||data.length!==width*height*4)
  throw new Error('Ungültiges Bildformat')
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
 if(mode==='photo')softenBands(data,width,fixed)
 let result=data
 const canvas={width,height,getContext:()=>({
  getImageData:()=>({data,width,height}),
  putImageData:(image:{data:Uint8ClampedArray})=>{result=image.data}
 })}
 await ditherImage(canvas,canvas,{palette:monochrome?mono:color,processingPreset:'balanced',
  colorMatching:sticker?'rgb':'lab',
  toneMapping:monochrome?undefined:sticker?{mode:'contrast',saturation:.245,contrast:.17,exposure:-.1}:
   {mode:'contrast',saturation:.17,contrast:.15,exposure:-.06},
  ditheringType:'errorDiffusion',errorDiffusionMatrix:monochrome?'floydSteinberg':'fan',serpentine:true,processingEngine:'js',adjustmentEngine:'js'})
 const out=new Uint8Array(width*height/2)
 for(let i=0;i<result.length;i+=4){
  const v=palette.get(colorNumber(result,i))
  if(v===undefined)throw new Error('Unbekannte Displayfarbe')
  plot(out,i/4,fixed[i/4]?fixed[i/4]-1:v)
 }
 return out
}
