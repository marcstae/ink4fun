import {useLayoutEffect,useRef,useState,type PointerEvent} from 'react'
import {RotateCcw} from 'lucide-react'
import {clamp,rotateCrop,type Crop,type Pose} from '../lib/drawing.ts'
import {Dialog} from './common.tsx'

const grips={n:'Oberer Rand',s:'Unterer Rand',w:'Linker Rand',e:'Rechter Rand',
 nw:'Ecke oben links',ne:'Ecke oben rechts',sw:'Ecke unten links',se:'Ecke unten rechts'}
type Drag={id:number;x:number;y:number;grip:string;start:Crop}

export default function PhotoCrop({image,pose,close,apply}:{image:HTMLImageElement;pose:Pose;close:()=>void;apply:(crop?:Crop)=>void}){
 const {naturalWidth:w,naturalHeight:h}=image
 const {turn}=pose
 const width=turn%180?h:w,height=turn%180?w:h
 const full={x:0,y:0,width,height}
 const initial=pose.crop?rotateCrop(pose.crop,w,h,turn):full
 const [box,setBox]=useState(initial)
 const canvas=useRef<HTMLCanvasElement>(null)
 const drag=useRef<Drag|undefined>(undefined)
 const whole=box.width===width&&box.height===height
 function finish(){
  if(box.x===initial.x&&box.y===initial.y&&box.width===initial.width&&box.height===initial.height)return close()
  apply(whole?undefined:rotateCrop(box,width,height,(360-turn)%360))
 }
 useLayoutEffect(()=>{
  const node=canvas.current!,ctx=node.getContext('2d')!
  const scale=Math.min(1,1600/Math.max(width,height))
  node.width=Math.max(1,Math.round(width*scale));node.height=Math.max(1,Math.round(height*scale))
  ctx.translate(node.width/2,node.height/2)
  ctx.rotate(turn*Math.PI/180)
  ctx.drawImage(image,-w*scale/2,-h*scale/2,w*scale,h*scale)
  return ()=>{node.width=0}
 },[image,turn])
 function adjust(start:Crop,grip:string,dx:number,dy:number){
  if(!grip){
   setBox({...start,x:clamp(start.x+dx,0,width-start.width),y:clamp(start.y+dy,0,height-start.height)})
   return
  }
  const right=start.x+start.width,bottom=start.y+start.height
  const x=grip.includes('w')?clamp(start.x+dx,0,right-1):start.x
  const y=grip.includes('n')?clamp(start.y+dy,0,bottom-1):start.y
  setBox({x,y,width:(grip.includes('e')?clamp(right+dx,x+1,width):right)-x,
   height:(grip.includes('s')?clamp(bottom+dy,y+1,height):bottom)-y})
 }
 function move(e:PointerEvent){
  const a=drag.current
  if(!a||a.id!==e.pointerId)return
  const rect=canvas.current!.getBoundingClientRect()
  adjust(a.start,a.grip,Math.round((e.clientX-a.x)*width/rect.width),Math.round((e.clientY-a.y)*height/rect.height))
 }
 return <Dialog title="Foto zuschneiden" close={close} wide>
  <div className="stack small crop-editor">
   <p>Ziehe an den Rändern oder verschiebe den Rahmen.</p>
   <div className="crop-stage">
    <div className="crop-image" style={{width:'min(100%, calc(var(--crop-height) * '+width/height+'))',aspectRatio:width+'/'+height}}>
     <canvas ref={canvas} role="img" aria-label="Ganzes Foto"/>
     <div className="crop-box" style={{left:100*box.x/width+'%',top:100*box.y/height+'%',width:100*box.width/width+'%',height:100*box.height/height+'%'}}
      onPointerDown={e=>{
       if(drag.current||e.button!==0)return
       e.currentTarget.setPointerCapture(e.pointerId)
       drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,start:box,grip:(e.target as HTMLElement).dataset.grip||''}
      }}
      onPointerMove={move}
      onPointerUp={e=>{if(drag.current?.id===e.pointerId){move(e);drag.current=undefined}}}
      onLostPointerCapture={e=>{if(drag.current?.id===e.pointerId){setBox(drag.current.start);drag.current=undefined}}}
      onKeyDown={e=>{
       if(!e.key.startsWith('Arrow'))return
       e.preventDefault()
       const step=e.shiftKey?10:1
       adjust(box,(e.target as HTMLElement).dataset.grip||'',e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0)
      }}>
      <button className="crop-move" aria-label="Ausschnitt verschieben"/>
      {Object.entries(grips).map(([grip,name])=><button key={grip} data-grip={grip} aria-label={name}/>)}
     </div>
    </div>
   </div>
   <div className="row between">
    <button disabled={whole} onClick={()=>setBox(full)}><RotateCcw/>Ganzes Foto</button>
    <small aria-live="polite">{box.width} × {box.height} px</small>
   </div>
   <div className="row buttons">
    <button onClick={close}>Abbrechen</button>
    <button className="primary" onClick={finish}>Übernehmen</button>
   </div>
  </div>
 </Dialog>
}
