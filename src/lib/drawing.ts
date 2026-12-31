import {getStroke} from 'perfect-freehand'
import {ink,unpack} from './panel.ts'
export type Tool='fine'|'pen'|'marker'|'erase'|'text'|'pan'|'photo'|'sticker'
export type Point=[number,number,number]
export type Stroke={tool:'fine'|'pen'|'marker'|'erase';size:number;color:number;points:Point[];pressure:boolean}
export type Crop={x:number;y:number;width:number;height:number}
export type Pose={x:number;y:number;scale:number;turn:number;crop?:Crop}
export type Picture={source:string|ArrayBuffer|Blob;pose?:Pose}
export type Images=Map<Picture['source'],HTMLImageElement>
export type Note={id:string;x:number;y:number;width:number;size:number;serif:boolean;align:'left'|'center'|'right';color:number;text:string}
export type Sticker={id:string;title:string;image:ArrayBuffer;x:number;y:number;width:number;height:number}
export type Sheet={pictures:Picture[];lines:Stroke[];texts:Note[];stickers:Sticker[]}
export type View={x:number;y:number;zoom:number}
export const empty=(id?:string):Sheet=>({pictures:id?[{source:id}]:[],lines:[],texts:[],stickers:[]})
export const hasPhoto=(sheet:Sheet)=>sheet.pictures.some(p=>typeof p.source!=='string')
export const fitView:View={x:400,y:240,zoom:1}
export const fitPose:Pose={x:400,y:240,scale:1,turn:0}
export const clamp=(value:number,min:number,max:number)=>Math.min(Math.max(min,value),max)
export function heartView(width:number,height:number):View{
 if(!width||!height)return fitView
 const fit=Math.min(width/800,height/480)
 return {x:400,y:100,zoom:clamp(Math.min(width/270,height/280,2.4)/fit,1.4,3)}
}
export function sizeOf(view:View,width:number,height:number){
 const unit=Math.min(width/800,height/480)*clamp(view.zoom,1,8)||1
 const halfW=Math.min(400,width/(2*unit)),halfH=Math.min(240,height/(2*unit))
 const x=clamp(view.x,halfW,800-halfW),y=clamp(view.y,halfH,480-halfH)
 return {unit,x,y,left:width/2-x*unit,top:height/2-y*unit,halfW,halfH}
}
export function rotateCrop(crop:Crop,width:number,height:number,turn:number){
 for(let i=0;i<turn;i+=90){
  crop={x:height-crop.y-crop.height,y:crop.x,width:crop.height,height:crop.width}
  ;[width,height]=[height,width]
 }
 return crop
}
export function framePose(source:HTMLImageElement,pose:Pose=fitPose,fill=false){
 const crop=pose.crop??{x:0,y:0,width:source.naturalWidth,height:source.naturalHeight}
 const w=pose.turn%180?crop.height:crop.width
 const h=pose.turn%180?crop.width:crop.height
 const factor=Math.min(800/w,480/h)
 const cover=Math.max(800/w,480/h)/factor
 const scale=fill?cover:clamp(pose.scale,.15,Math.max(8,cover))
 const sw=w*factor*scale,sh=h*factor*scale
 return {pose:{...pose,x:clamp(pose.x,12-sw/2,788+sw/2),y:clamp(pose.y,12-sh/2,468+sh/2),scale},crop,factor:factor*scale,cover,width:sw,height:sh}
}
export function movePicture(pictures:Picture[],index:number,pose:Pose){
 return pictures.map((p,i)=>i===index?{...p,pose}:p)
}
export function surface(w=800){
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=w*3/5
 return canvas
}
export function context(canvas:HTMLCanvasElement){
 const ctx=canvas.getContext('2d')
 if(!ctx)throw new Error('Zeichenfläche belegt. Bitte andere Tabs schliessen.')
 const scale=canvas.width/800
 ctx.setTransform(scale,0,0,scale,0,0)
 return ctx
}
export function background(canvas:HTMLCanvasElement,pictures:Picture[],images:Images,transparent=false){
 const ctx=context(canvas)
 if(!transparent){ctx.fillStyle='#fff';ctx.fillRect(0,0,800,480)}
 for(const picture of pictures){
  const img=images.get(picture.source)
  if(!img)continue
  const {factor,pose,crop}=framePose(img,picture.pose)
  ctx.save()
  ctx.translate(pose.x,pose.y)
  ctx.rotate(pose.turn*Math.PI/180)
  ctx.scale(factor,factor)
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(img,crop.x,crop.y,crop.width,crop.height,-crop.width/2,-crop.height/2,crop.width,crop.height)
  ctx.restore()
 }
}
export function stroke(ctx:CanvasRenderingContext2D,s:Stroke){
 const p=s.points
 if(!p.length)return
 ctx.save()
 ctx.lineWidth=s.size
 ctx.lineCap='round';ctx.lineJoin='round'
 ctx.strokeStyle=ctx.fillStyle=ink[s.color]
 if(s.tool==='erase')ctx.globalCompositeOperation='destination-out'
 ctx.beginPath()
 if(p.length===1){
  ctx.arc(p[0][0],p[0][1],s.size/2,0,2*Math.PI);ctx.fill()
 }else if(s.tool==='pen'){
  const curve=getStroke(p,{size:s.size,thinning:.48,smoothing:.42,streamline:.29,simulatePressure:!s.pressure,last:true})
  if(curve.length){
   ctx.moveTo(curve[0][0],curve[0][1])
   for(let i=1;i<curve.length;i++){
    const [x,y]=curve[i],next=curve[(i+1)%curve.length]
    ctx.quadraticCurveTo(x,y,(x+next[0])/2,(y+next[1])/2)
   }
   ctx.closePath();ctx.fill()
  }
 }else{
  ctx.moveTo(p[0][0],p[0][1])
  for(let i=1;i<p.length-1;i++){
   ctx.quadraticCurveTo(p[i][0],p[i][1],(p[i][0]+p[i+1][0])/2,(p[i][1]+p[i+1][1])/2)
  }
  ctx.lineTo(p[p.length-1][0],p[p.length-1][1]);ctx.stroke()
 }
 ctx.restore()
}
export function drawLines(canvas:HTMLCanvasElement,lines:Stroke[]){
 const ctx=context(canvas)
 ctx.clearRect(0,0,800,480)
 for(const s of lines)stroke(ctx,s)
}
export function noteFont(n:Note,photo=false){
 const weight=n.serif?(photo?600:500):photo?(n.size<26?760:820):700
 return weight+' '+n.size+'px '+(n.serif?'"Lora",serif':'"Nunito Sans Variable",sans-serif')
}
export function textRows(n:Note,ctx:CanvasRenderingContext2D){
 ctx.font=noteFont(n)
 const rows:string[]=[]
 for(const para of n.text.split('\n')){
  let row=''
  for(const piece of para.split(/(\s+)/)){
   if(!piece)continue
   if(ctx.measureText(row+piece).width>n.width&&row.trim()){
    rows.push(row.trimEnd());row=''
   }
   if(ctx.measureText(piece).width>n.width){
    for(const char of piece){
     if(ctx.measureText(row+char).width>n.width&&row){rows.push(row);row=''}
     row+=char
    }
   }else if(row||piece.trim())row+=piece
  }
  rows.push(row.trimEnd())
 }
 return rows
}
export const noteHeight=(n:Note,ctx:CanvasRenderingContext2D)=>Math.ceil(textRows(n,ctx).length*n.size*1.26)
export function positionNote(n:Note,ctx:CanvasRenderingContext2D){
 const width=clamp(n.width,Math.max(72,n.size*1.4),790)
 const h=noteHeight({...n,width},ctx)
 return {...n,width,x:clamp(n.x,4,796-width),y:clamp(n.y,4,Math.max(4,476-h))}
}
export function drawText(ctx:CanvasRenderingContext2D,notes:Note[],photo=false){
 const scale=ctx.getTransform().a
 const snap=(n:number)=>photo?Math.round(n*scale)/scale:n
 for(const n of notes){
  // Wrap with the original metrics so a heavier cut never pushes a saved line off the page.
  const rows=textRows(n,ctx)
  ctx.save()
  ctx.fillStyle=ink[n.color];ctx.textBaseline='alphabetic';ctx.textAlign=n.align
  const x=n.x+(n.align==='left'?0:n.align==='center'?n.width/2:n.width)
  if(photo){
   ctx.font=noteFont(n,true)
   ctx.letterSpacing=n.size*.014+'px'
  }
  rows.forEach((row,i)=>ctx.fillText(row,snap(x),snap(n.y+n.size*(.96+i*1.26)),photo?n.width:undefined))
  ctx.restore()
 }
}
export function paintPreview(canvas:HTMLCanvasElement,bytes:Uint8Array,paper=true){
 canvas.width=800;canvas.height=480
 context(canvas).putImageData(new ImageData(unpack(bytes,paper),800,480),0,0)
}
export async function loadFonts(){
 await Promise.all([document.fonts.load('500 32px "Lora"'),document.fonts.load('600 32px "Lora"'),document.fonts.load('700 32px "Nunito Sans Variable"')])
}
