import sharp from 'sharp'
import {dither} from '../lib/dither.ts'
import {type Settings} from '../lib/model.ts'
import {blit} from './render.ts'
import {line,paragraph} from './typeset.ts'
import {animal} from './moments.ts'
import type {DayImage} from './daily.ts'
import {header,date} from './section.ts'
import {swissMap} from './tiles.ts'

type Art=Pick<ReturnType<typeof animal>,'weather'|'cell'>
export type PhotoSlot=({story:DayImage}|{art:Art})&{x:number;y:number;w:number;h:number}

const drawings=new Map<string,Uint8Array>()
async function drawing({weather,cell}:Art,size:number){
 const key=weather+':'+cell+':'+size
 const cached=drawings.get(key)
 if(cached)return cached
 // The cloud sheet has two tails just over the nominal column boundary.
 const row=Math.floor(cell/4),col=cell%4,edges=[0,314,627,941,1254],columns=edges.slice()
 if(weather==='cloud'&&row===1)columns[3]=932
 if(weather==='cloud'&&row===3)columns[2]=623
 const left=columns[col],top=edges[row]
 const pixels=await sharp('output/tiere/'+weather+'.png')
  .extract({left,top,width:columns[col+1]-left,height:edges[row+1]-top})
  .resize(size,size,{fit:'contain',background:'white'}).flatten({background:'white'})
  .sharpen({sigma:.85,m1:1,m2:2}).ensureAlpha().raw().toBuffer()
 const bitmap=await dither(size,size,new Uint8ClampedArray(pixels),'sticker')
 if(drawings.size>=96)drawings.delete(drawings.keys().next().value!)
 drawings.set(key,bitmap)
 return bitmap
}

export function animalBox(s:Settings,day:string,code:number|undefined,x:number,y:number,w:number,h:number,photos:PhotoSlot[]){
 const {weather,cell,size,left,top,svg}=animal(s,day,code,w,h)
 photos.push({art:{weather,cell},x:Math.round((x+left)/2)*2,y:Math.round(y+top),w:size,h:size})
 return svg
}
const rasters=new WeakMap<DayImage,Map<string,Uint8Array>>()
export async function paintPhoto(page:Uint8Array,slot:PhotoSlot){
 const {x,y,w,h}=slot
 if('art' in slot)return blit(page,await drawing(slot.art,w),x,y,w,h)
 const {story}=slot
 if(!story.picture)return
 const sizes=rasters.get(story)||new Map<string,Uint8Array>()
 const key=w+'x'+h
 let bitmap=sizes.get(key)
 if(!bitmap){
  const image=sharp(story.picture,{limitInputPixels:16000000})
  const sky=story.date!=='1946'
  image.autoOrient().resize(w,h,{fit:sky?'contain':'cover',background:'white'}).flatten({background:'white'})
  if(sky)image.sharpen({sigma:1,m1:1,m2:2})
  else image.normalise({lower:15,upper:85}).sharpen({sigma:1,m1:.6,m2:1.4})
  const raw=await image.ensureAlpha().raw().toBuffer()
  bitmap=await dither(w,h,new Uint8ClampedArray(raw),sky?'photo':'mono')
  sizes.set(key,bitmap);rasters.set(story,sizes)
 }
 blit(page,bitmap,x,y,w,h)
}

export function photoBox(story:DayImage,x:number,y:number,w:number,h:number,photos:PhotoSlot[]){
 const sky=story.date!=='1946',big=h>300
 const head=sky?header('apod',w,'NASA',date(story.date)):header('air',w,'swisstopo','1946')
 const title=story.title
 const name=paragraph(0,0,w,big?74:sky?54:24,title,big?['title','lead','strong']:sky?['lead','strong','body']:['lead','strong','label'])
 const limit=big?sky?243:w:Math.min(h-41-name.height,152)
 const height=sky&&story.aspect?Math.min(limit,Math.round(w/story.aspect)):limit
 if(story.picture)photos.push({story,x,y:y+30,w,h:height})
 const start=height+42
 let content=head+'<g transform="translate(0 '+start+')">'+name.svg+'</g>'
 if(big&&sky)content+=paragraph(0,start+name.height+12,w,h-start-name.height-12,story.credit,['body','caption']).svg
 if(big&&!sky&&story.centre){
  const {span}=story.centre,px=Math.round(100*w/span)
  content+=swissMap(story.centre,0,284,w)+line(0,h-18,w-px-8,'Luftbild von 1946','caption')+
   '<path d="M'+(w-px-1)+' '+(h-12)+'v5h'+px+'v-5" fill="none" stroke="black" stroke-width="2"/>'+
   line(w,h-30,Math.max(45,px),'100 m','caption','black','end')
 }
 return content
}
