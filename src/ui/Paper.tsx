import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react'
import {Focus,Hand,Maximize2,Minus,Plus} from 'lucide-react'
import {background,clamp,context,drawLines,drawText,fitPose,fitView,framePose,hasPhoto,heartView,loadFonts,movePicture,noteHeight,positionNote,sizeOf,stroke,surface,type Images,type Sticker,type Note,type Point,type Pose,type Sheet,type Stroke,type Tool,type View} from '../lib/drawing.ts'
import {drawStickers,positionSticker,replaceSticker} from '../lib/stickers.ts'
import {IconButton} from './common.tsx'

type Props={
 sheet:Sheet;images:Images;photoIndex:number;selectPhoto:(index:number)=>void;size:number;color:number;tool:Tool;first:boolean;guide:boolean;pencil:boolean
 selected?:Sticker;selectSticker:(id:string)=>void
 commit:(sheet:Sheet)=>void;editText:(note?:Note,x?:number,y?:number)=>void;visible:(yes:boolean)=>void;focus:boolean
}
type Active={pointer:number;type:string;start:Point;view:View;pose:Pose;tapPhoto?:number;line?:Stroke;sticker?:Sticker;note?:Note;gesture?:number;resize?:boolean;pan?:boolean}
function pointer(p:PointerEvent):Point{return [p.clientX,p.clientY,p.pointerType==='pen'?clamp(p.pressure||.35,.08,1):.5]}
function distance(p:Point,q:Point){return Math.hypot(p[0]-q[0],p[1]-q[1])}
function middle(p:Point,q:Point):Point{return [(p[0]+q[0])/2,(p[1]+q[1])/2,.5]}
export function HeartGuide(){return <svg viewBox="0 0 800 480" aria-hidden="true"><path d="M400 173 C369 143 319 103 319 63 C319 13 379 8 400 63 C421 8 481 13 481 63 C481 103 431 143 400 173Z" fill="none" stroke="#ce6664" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 8" opacity=".68"/></svg>}
export default function Paper({sheet,images,photoIndex,selectPhoto,size,color,tool,first,guide,pencil,selected,selectSticker,commit,editText,visible,focus}:Props){
 const area=useRef<HTMLDivElement>(null)
 const base=useRef<HTMLCanvasElement>(null)
 const lines=useRef<HTMLCanvasElement>(null)
 const stickerLayer=useRef<HTMLCanvasElement>(null)
 const texts=useRef<HTMLCanvasElement>(null)
 const sealed=useRef<HTMLCanvasElement|null>(null)
 const previous=useRef<Stroke[]>([])
 const hasInk=useRef(false)
 const [dims,setDims]=useState({width:0,height:0})
 const [manual,setView]=useState<View>()
 const [dragNote,setDragNote]=useState<Note>()
 const [dragSticker,setDragSticker]=useState<Sticker>()
 const liveSticker=useRef<Sticker|undefined>(undefined)
 const frame=dragSticker||selected
 const [dragPose,setDragPose]=useState<Pose>()
 const livePose=useRef<Pose|undefined>(undefined)
 const picture=sheet.pictures[photoIndex],image=images.get(picture?.source)
 const photoFrame=tool==='photo'&&sheet.pictures.length>1&&image&&framePose(image,dragPose||picture.pose)
 const photo=hasPhoto(sheet)
 const saved=useRef<View|undefined>(undefined)
 const active=useRef<Active|undefined>(undefined)
 const fingers=useRef(new Map<number,Point>())
 const pending=useRef(0)
 const [space,setSpace]=useState(false)
 const [fontReady,setFontReady]=useState(false)
 const downClick=useRef(0)
 const {width,height}=dims
 const view=manual??(first?heartView(width,height):fitView)
 const {left,top,unit,x,y,halfW,halfH}=sizeOf(view,width,height)
 function toggleZoom(){
  if(view.zoom>1.01){saved.current={x,y,zoom:view.zoom};setView(fitView)}
  else if(first)setView(undefined)
  else setView(saved.current||{x:400,y:240,zoom:clamp(Math.min(width/270,height/360)/unit,1.4,3.5)})
 }
 useLayoutEffect(()=>{
  const node=area.current!
  const measure=()=>setDims({width:node.clientWidth,height:node.clientHeight})
  const obs=new ResizeObserver(measure)
  obs.observe(node);measure()
  // A saved draft can need a cut that nothing else on the page has requested yet.
  const ready=()=>setFontReady(true)
  void loadFonts().then(ready,ready)
  return ()=>{obs.disconnect();cancelAnimationFrame(pending.current)}
 },[])
 useLayoutEffect(()=>{
  background(base.current!,dragPose?movePicture(sheet.pictures,photoIndex,dragPose):sheet.pictures,images)
 },[sheet.pictures,images,dragPose,photoIndex])
 useLayoutEffect(()=>{
  const cache=sealed.current??=surface(1600)
  const saved=previous.current,last=sheet.lines.at(-1)
  const appended=last&&sheet.lines.length===saved.length+1&&saved.every((s,i)=>s===sheet.lines[i])
  if(appended)stroke(context(cache),last)
  else drawLines(cache,sheet.lines)
  previous.current=sheet.lines
  const ctx=context(lines.current!)
  ctx.clearRect(0,0,800,480);ctx.drawImage(cache,0,0,800,480)
  // Appending ink cannot empty the sheet. Avoid reading 6 MB back from the GPU per stroke.
  if(appended&&last.tool!=='erase'&&hasInk.current)return
  hasInk.current=false
  if(sheet.lines.length){
   const pixels=context(cache).getImageData(0,0,1600,960).data
   for(let i=3;i<pixels.length;i+=4)if(pixels[i]>110){hasInk.current=true;break}
  }
  visible(hasInk.current)
 },[sheet.lines,visible])
 useLayoutEffect(()=>{
  if(!stickerLayer.current)return
  const ctx=context(stickerLayer.current)
  ctx.clearRect(0,0,800,480)
  drawStickers(ctx,dragSticker?replaceSticker(sheet.stickers,dragSticker):sheet.stickers)
 },[sheet.stickers,dragSticker])
 const notes=dragNote?sheet.texts.map(n=>n.id===dragNote.id?dragNote:n):sheet.texts
 useLayoutEffect(()=>{
  const ctx=context(texts.current!)
  ctx.clearRect(0,0,800,480);drawText(ctx,notes,photo)
 },[sheet.texts,photo,dragNote,fontReady])
 function local(p:Point):Point{
  const r=area.current!.getBoundingClientRect()
  return [(p[0]-r.left-left)/unit,(p[1]-r.top-top)/unit,p[2]]
 }
 function zoomBy(factor:number,px=width/2,py=height/2){
  const zoom=clamp(view.zoom*factor,1,8),next=unit*zoom/view.zoom
  setView({zoom,x:x+(px-width/2)*(1/unit-1/next),y:y+(py-height/2)*(1/unit-1/next)})
 }
 useEffect(()=>{
  const node=area.current!
  const wheel=(e:WheelEvent)=>{
   e.preventDefault()
   const rect=node.getBoundingClientRect()
   if(e.ctrlKey||e.metaKey||!e.deltaX&&e.deltaMode!==0)zoomBy(Math.exp(-clamp(e.deltaY,-200,200)*.012),e.clientX-rect.left,e.clientY-rect.top)
   else if(view.zoom<=1.01&&e.deltaY<0||Math.abs(e.deltaY)>=80)zoomBy(e.deltaY<0?1.2:1/1.2,e.clientX-rect.left,e.clientY-rect.top)
   else setView({zoom:view.zoom,x:x+e.deltaX/unit,y:y+e.deltaY/unit})
  }
  node.addEventListener('wheel',wheel,{passive:false})
  return ()=>node.removeEventListener('wheel',wheel)
 },[view,width,height])
 useEffect(()=>{
  function key(e:KeyboardEvent){
   if(document.querySelector('dialog[open]')||e.target instanceof HTMLInputElement)return
   if(e.code==='Space'&&(e.target===document.body||e.target===area.current)){e.preventDefault();setSpace(e.type==='keydown')}
   if(e.type==='keydown'&&!e.metaKey&&!e.ctrlKey){
    if(e.key==='+'||e.key==='=')zoomBy(1.25)
    if(e.key==='-')zoomBy(.8)
    if(e.key==='0')setView(fitView)
    if(e.key.startsWith('Arrow')&&e.target===area.current&&tool!=='sticker'&&tool!=='photo'){
     e.preventDefault()
     setView({zoom:view.zoom,x:x+(e.key==='ArrowLeft'?-30:e.key==='ArrowRight'?30:0),y:y+(e.key==='ArrowUp'?-30:e.key==='ArrowDown'?30:0)})
    }
   }
  }
  const blur=()=>setSpace(false)
  window.addEventListener('keydown',key);window.addEventListener('keyup',key);window.addEventListener('blur',blur)
  return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);window.removeEventListener('blur',blur)}
 },[view,width,height,tool])
 function redraw(){
  pending.current=0
  if(!lines.current||!sealed.current)return
  const ctx=context(lines.current)
  ctx.clearRect(0,0,800,480);ctx.drawImage(sealed.current,0,0,800,480)
  if(active.current?.line)stroke(ctx,active.current.line)
 }
 function finishLine(a:Active){
  if(a.line)commit({...sheet,lines:[...sheet.lines,a.line]})
  active.current=undefined
 }
 function start(e:ReactPointerEvent<HTMLDivElement>){
  if(e.button!==0&&e.button!==1)return
  if(active.current?.type==='pen'&&e.pointerType!=='pen')return
  const pt=pointer(e.nativeEvent)
  const pts=fingers.current
  if(e.pointerType==='pen'){pts.clear();active.current=undefined;redraw()}
  area.current!.setPointerCapture(e.pointerId);pts.set(e.pointerId,pt)
  const a:Active={pointer:e.pointerId,type:e.pointerType,start:pt,view:{x,y,zoom:view.zoom},pose:livePose.current||picture?.pose||fitPose}
  if(pts.size===2){
   const prev=active.current
   if(prev?.line&&distance(prev.start,[...pts.values()][0])>9)finishLine(prev)
   active.current=undefined;redraw();setDragNote(undefined)
   const [one,two]=[...pts.values()]
   a.gesture=Math.max(5,distance(one,two))
   a.start=middle(one,two)
   if(tool==='sticker')a.sticker=liveSticker.current||prev?.sticker||selected
   active.current=a
   return
  }
  if(pts.size!==1)return
  const p=local(pt)
  const inside=p[0]>=0&&p[1]>=0&&p[0]<=800&&p[1]<=480
  if(space||e.button===1||tool==='pan'||!inside)a.pan=true
  else if(tool==='sticker'){
   const corner=selected&&Math.hypot(p[0]-selected.x-selected.width/2,p[1]-selected.y-selected.height/2)<Math.min(19/unit,Math.max(selected.width,selected.height)*.3)
   const contains=(s:Sticker)=>Math.abs(p[0]-s.x)<=s.width/2+4/unit&&Math.abs(p[1]-s.y)<=s.height/2+4/unit
   const hit=selected&&(corner||contains(selected))?selected:[...sheet.stickers].reverse().find(contains)
   if(hit){
    a.sticker=hit;a.resize=!!corner
    selectSticker(hit.id)
   }else a.pan=true
  }else if(tool==='text'){
   const ctx=context(texts.current!)
   a.note=[...sheet.texts].reverse().find(n=>p[0]>=n.x-6&&p[0]<=n.x+n.width+6&&p[1]>=n.y-6&&p[1]<=n.y+noteHeight(n,ctx)+6)
   if(a.note)a.resize=Math.abs(p[0]-a.note.x-a.note.width)<18/unit
  }else if(tool==='photo'){
   if(sheet.pictures.length>1){
    const contains=(item:typeof picture)=>{
     const img=images.get(item.source)
     if(!img)return false
     const {pose,width,height}=framePose(img,item.pose)
     return Math.abs(p[0]-pose.x)<=width/2&&Math.abs(p[1]-pose.y)<=height/2
    }
    const hit=sheet.pictures.findLastIndex(contains)
    if(hit<0)a.pan=true
    // A covered photo selected with the layer button must still be draggable.
    else if(hit!==photoIndex&&contains(picture))a.tapPhoto=hit
    else{selectPhoto(hit);a.pose=sheet.pictures[hit].pose||fitPose}
   }
  }else{
   if(pencil&&e.pointerType==='touch')return
   a.line={tool,color,size,pressure:e.pointerType==='pen'&&e.pressure!==.5,points:[p]}
  }
  active.current=a
  if(a.line)redraw()
 }
 function sample(a:Active,event:PointerEvent){
  if(!a.line)return
  const p=local(pointer(event)),pts=a.line.points
  if(distance(p,pts[pts.length-1])>.28){
   if(event.pointerType==='pen'&&event.pressure>0&&event.pressure!==.5)a.line.pressure=true
   pts.push(p)
  }
 }
 function move(e:ReactPointerEvent<HTMLDivElement>){
  if(!fingers.current.has(e.pointerId))return
  let pt=pointer(e.nativeEvent)
  fingers.current.set(e.pointerId,pt)
  const a=active.current
  if(!a||(!a.gesture&&a.pointer!==e.pointerId))return
  let ratio=1
  if(a.gesture){
   const [one,two]=[...fingers.current.values()]
   if(!one||!two)return
   ratio=distance(one,two)/a.gesture;pt=middle(one,two)
  }
  const dx=pt[0]-a.start[0],dy=pt[1]-a.start[1]
  if(a.line){
   for(const ev of e.nativeEvent.getCoalescedEvents?.()||[])sample(a,ev)
   sample(a,e.nativeEvent)
   if(!pending.current)pending.current=requestAnimationFrame(redraw)
  }else if(a.sticker){
   const s=a.sticker,from=local(a.start),to=local(pt)
   if(a.resize)ratio=Math.hypot(to[0]-s.x,to[1]-s.y)/Math.max(1,Math.hypot(from[0]-s.x,from[1]-s.y))
   const resized=positionSticker(s,s.x,s.y,ratio)
   const scale=resized.width/s.width
   liveSticker.current=a.resize?resized:positionSticker(resized,to[0]+(s.x-from[0])*scale,to[1]+(s.y-from[1])*scale)
   setDragSticker(liveSticker.current)
  }else if(tool==='photo'&&image&&!a.pan){
   const old=local(a.start),at=local(pt)
   const scale=framePose(image,{...a.pose,scale:a.pose.scale*ratio}).pose.scale
   const pos=framePose(image,{...a.pose,scale,x:at[0]+(a.pose.x-old[0])*scale/a.pose.scale,y:at[1]+(a.pose.y-old[1])*scale/a.pose.scale}).pose
   livePose.current=pos;setDragPose(pos)
  }else if(a.gesture||a.pan){
   const zoom=clamp(a.view.zoom*ratio,1,8)
   const factor=Math.min(width/800,height/480)
   const rect=area.current!.getBoundingClientRect()
   const startX=a.start[0]-rect.left-width/2,startY=a.start[1]-rect.top-height/2
   setView({zoom,x:a.view.x+startX/(factor*a.view.zoom)-(startX+dx)/(factor*zoom),y:a.view.y+startY/(factor*a.view.zoom)-(startY+dy)/(factor*zoom)})
  }else if(a.note){
   const n=a.note
   setDragNote(positionNote(a.resize?{...n,width:n.width+dx/unit}:{...n,x:n.x+dx/unit,y:n.y+dy/unit},context(texts.current!)))
  }
 }
 function end(e:ReactPointerEvent<HTMLDivElement>,cancel=false){
  if(!fingers.current.delete(e.pointerId))return
  const a=active.current
  if(!a||!a.gesture&&a.pointer!==e.pointerId)return
  active.current=undefined
  const tap=distance(a.start,pointer(e.nativeEvent))<5
  if(!cancel&&a.line){sample(a,e.nativeEvent);finishLine(a)}
  else if(!cancel&&a.sticker&&liveSticker.current)commit({...sheet,stickers:replaceSticker(sheet.stickers,liveSticker.current)})
  else if(!cancel&&tap&&a.tapPhoto!==undefined)selectPhoto(a.tapPhoto)
  else if(!cancel&&tool==='photo'&&livePose.current)commit({...sheet,pictures:movePicture(sheet.pictures,photoIndex,livePose.current)})
  else if(!cancel&&a.pan&&tap&&tool==='pan'){
   if(performance.now()-downClick.current<320)toggleZoom()
   downClick.current=performance.now()
  }else if(!cancel&&!a.pan&&!a.gesture&&tool==='text'){
   const at=local(a.start)
   if(tap)editText(a.note,at[0],at[1])
   else if(dragNote){
    const ctx=context(texts.current!)
    if(noteHeight(dragNote,ctx)<=472)commit({...sheet,texts:notes})
   }
  }
  if(cancel)redraw()
  livePose.current=undefined;setDragPose(undefined);setDragNote(undefined)
  liveSticker.current=undefined;setDragSticker(undefined)
 }
 return <div className="paper-zone">
  <div className={'viewport '+(space||tool==='pan'||tool==='photo'||tool==='sticker'?'moving':tool==='text'?'typing':'drawing')}
    ref={area} tabIndex={0} aria-label="Zeichenfläche, 800 mal 480 Bildpunkte" role="application"
    onPointerDown={start} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)}
    onLostPointerCapture={e=>end(e,true)} onContextMenu={e=>e.preventDefault()}>
   <div className="paper" style={{left,top,width:800*unit,height:480*unit}}>
    <canvas ref={base} width="1600" height="960"/>
    {!!sheet.stickers.length&&<canvas ref={stickerLayer} className="sticker-layer" width="1600" height="960"/>}
    <canvas ref={lines} width="1600" height="960"/>
    <canvas ref={texts} width="1600" height="960"/>
    {guide&&<HeartGuide/>}
    {photoFrame&&<div className="photo-frame" style={{left:(photoFrame.pose.x-photoFrame.width/2)*unit,top:(photoFrame.pose.y-photoFrame.height/2)*unit,width:photoFrame.width*unit,height:photoFrame.height*unit}}/>}
    {tool==='sticker'&&frame&&<div className="sticker-frame" style={{left:(frame.x-frame.width/2)*unit,top:(frame.y-frame.height/2)*unit,width:frame.width*unit,height:frame.height*unit}}/>}
    {tool==='text'&&texts.current&&notes.map(n=><div key={n.id} className="text-frame" style={{left:n.x*unit,top:n.y*unit,width:n.width*unit,height:noteHeight(n,context(texts.current!))*unit}}/>)}
   </div>
  </div>
  <div className="zoom-bar">
   {!focus&&<IconButton label="Verkleinern" onClick={()=>zoomBy(.8)} disabled={view.zoom<=1}><Minus/></IconButton>}
   <button className="zoom-toggle" type="button" onClick={toggleZoom}>{view.zoom>1.01?<><Maximize2/>Ganzes Bild</>:<><Focus/>{first?'Zum Herz':'Detail'}</>}</button>
   {!focus&&<IconButton label="Vergrössern" onClick={()=>zoomBy(1.25)} disabled={view.zoom>=8}><Plus/></IconButton>}
   {!focus&&view.zoom>1.01&&<span aria-hidden="true" className="map"><span style={{left:(x-halfW)/8+'%',top:(y-halfH)/4.8+'%',width:halfW/4+'%',height:halfH/2.4+'%'}}/></span>}
   {tool==='pan'&&<Hand aria-hidden="true"/>}
  </div>
 </div>
}
