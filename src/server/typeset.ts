import {bitmapFonts} from './bitmap-fonts.ts'

const escapeText=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/[\x00-\x1f]/g,' ')
export type Face=keyof typeof bitmapFonts
export type Ink='black'|'red'|'blue'|'lime'|'white'
type Glyph={advance:number;path:string;above:number;below:number}

// Decode the Latin-1 part of the same U8g2 strikes as the dashboard. Each run is one physical pixel high.
function decode(encoded:string){
 const b=Buffer.from(encoded,'base64')
 const glyphs=new Map<string,Glyph>()
 for(let p=23;b[p+1];p+=b[p+1]){
  let bit=(p+2)*8
  const read=(count:number)=>{
   const i=bit>>3,v=((b[i]|b[i+1]<<8)>>(bit%8))&((1<<count)-1)
   bit+=count
   return v
  }
  const signed=(count:number)=>read(count)-(1<<(count-1))
  const width=read(b[4]),height=read(b[5]),x=signed(b[6]),y=-height-signed(b[7]),advance=signed(b[8])
  let pos=0,path='',lastX=0,lastY=0
  while(pos<width*height){
   const skip=read(b[2]),run=read(b[3])
   do{
    pos+=skip
    for(let left=run;left>0;){
     const dx=pos%width,n=Math.min(left,width-dx),px=x+dx,py=y+Math.floor(pos/width)
     path+='m'+(px-lastX)+' '+(py-lastY)+'h'+n+'v1h-'+n+'z'
     lastX=px;lastY=py
     pos+=n;left-=n
    }
   }while(read(1))
  }
  glyphs.set(String.fromCharCode(b[p]),{advance,path,above:-y-b[13],below:y+b[13]+height})
 }
 return {glyphs,cap:b[13]}
}
const fonts=Object.fromEntries(Object.entries(bitmapFonts).map(([key,value])=>[key,decode(value)])) as Record<Face,ReturnType<typeof decode>>
export const leading={caption:17,label:17,body:19,strong:19,reading:23,lead:23,title:29,value:37,hero:44,banner:59,greeting:35,signature:21}

const clean=(text:string)=>text.normalize('NFC').replace(/\s+/g,' ').trim().replace(/[‑–—−]/g,'-')
 .replace(/[’‘]/g,"'").replace(/[“”„]/g,'"').replace(/…/g,'...').replace(/œ/g,'oe').replace(/Œ/g,'OE')
 .replace(/\ufe0f/g,'')
function glyph(c:string,f:Face){
 const {glyphs}=fonts[f]
 return glyphs.get(c)??glyphs.get(c.normalize('NFD')[0])??glyphs.get('?')!
}
export function width(text:string,f:Face){
 let w=0
 for(const c of clean(text))w+=glyph(c,f).advance
 return w
}
// Height relative to the cap line, including accents above and descenders below.
export function bounds(text:string,f:Face){
 let above=0,below=0
 for(const c of clean(text)){
  const g=glyph(c,f)
  above=Math.max(above,g.above)
  below=Math.max(below,g.below)
 }
 return {above,below}
}
function shortened(text:string,w:number,f:Face){
 if(width(text,f)<=w)return text
 const chars=Array.from(text)
 let size=width(text,f)+width('...',f)
 while(chars.length&&size>w)size-=glyph(chars.pop()!,f).advance
 return size>w?'':chars.join('').trimEnd()+'...'
}

// x and y denote the top of the capitals. Never rescale glyphs to fit a line.
export function line(x:number,y:number,w:number,text:string,f:Face='body',ink:Ink='black',align:'start'|'middle'|'end'='start'){
 const label=shortened(clean(text),w,f)
 if(!label)return ''
 let dx=0,path=''
 for(const c of label){
  const {advance,path:d}=glyph(c,f)
  if(d)path+='M'+dx+' 0'+d
  dx+=advance
 }
 const left=Math.round(x-(align==='start'?0:align==='end'?dx:dx/2))
 return '<path fill="'+ink+'" shape-rendering="crispEdges" transform="translate('+left+' '+(Math.round(y)+fonts[f].cap)+')" d="'+path+'"><title>'+escapeText(label)+'</title></path>'
}

export function wrap(text:string,w:number,f:Face){
 const rows:string[]=[]
 let row=''
 for(let word of clean(text).split(' ')){
  if(row&&width(row+' '+word,f)>w){rows.push(row);row=''}
  while(width(word,f)>w){
   const chars=Array.from(word)
   let i=0,span=width('-',f)
   while(i<chars.length-1&&span+glyph(chars[i],f).advance<=w)span+=glyph(chars[i++],f).advance
   if(!i)break
   rows.push(chars.slice(0,i).join('')+'-')
   word=chars.slice(i).join('')
  }
  row+=row?' '+word:word
 }
 if(row)rows.push(row)
 // Balance the last two lines without changing the number of rows or breaking a word.
 const i=rows.length-1
 if(i>0&&!rows[i-1].endsWith('-')){
  const words=rows[i-1].split(' ')
  while(words.length>1){
   const next=words.pop()+' '+rows[i],before=words.join(' ')
   if(width(next,f)>w||width(next,f)>=width(rows[i-1],f)||before.endsWith(' ·')||next.startsWith('· '))break
   rows[i-1]=before
   rows[i]=next
  }
 }
 return rows
}
export function paragraph(x:number,y:number,w:number,h:number,text:string,faces:Face[],ink:Ink='black'){
 let f=faces[0],rows:string[]=[],height=0,above=0
 const offsets:number[]=[]
 const words=clean(text).split(' ')
 for(f of faces){
  if(f!==faces.at(-1)&&words.some(word=>width(word,f)>w))continue
  rows=wrap(text,w,f)
  offsets.length=0
  height=above=0
  let bottom=0
  for(const row of rows){
   const box=bounds(row,f)
   const top=offsets.length?Math.max(height,bottom+1+box.above):0
   if(top+leading[f]>h+3)break
   if(!offsets.length)above=box.above
   offsets.push(top)
   bottom=top+box.below
   height=top+leading[f]
  }
  if(rows.length===offsets.length)break
 }
 const count=offsets.length,fits=rows.length===count
 if(!fits&&count)rows.splice(count-1,rows.length,rows.slice(count-1).join(' '))
 return {fits,height,above,
  svg:offsets.map((top,i)=>line(x,y+top,w,rows[i].replace(/^· | ·$/g,''),f,ink)).join('')}
}
