import {useLayoutEffect,useRef,useState} from 'react'
import {AlignLeft,AlignRight,AlignCenter,Trash2,ArrowUp,ArrowDown,ArrowLeft,ArrowRight} from 'lucide-react'
import {background,context,drawLines,drawText,hasPhoto,noteHeight,positionNote,surface,type Images,type Sheet,type Note} from '../lib/drawing.ts'
import {Dialog,IconButton,Palette} from './common.tsx'
import {drawStickers} from '../lib/stickers.ts'

export default function NoteEditor({initial,sheet,images,close,apply}:{initial:Note;sheet:Sheet;images:Images;close:()=>void;apply:(notes:Note[])=>void}){
 const [note,set]=useState(initial)
 const [ctx]=useState(()=>context(surface()))
 const preview=useRef<HTMLCanvasElement>(null)
 const edit=sheet.texts.some(n=>n.id===note.id)
 const valid=!!note.text.trim()&&noteHeight(note,ctx)<=472
 const others=sheet.texts.filter(n=>n.id!==note.id)
 function change(patch:Partial<Note>){set(positionNote({...note,...patch},ctx))}
 useLayoutEffect(()=>{
  const canvas=preview.current!
  background(canvas,sheet.pictures,images)
  drawStickers(context(canvas),sheet.stickers)
  const ink=surface()
  drawLines(ink,sheet.lines)
  const c=context(canvas);c.drawImage(ink,0,0,800,480)
  drawText(c,[...others,note],hasPhoto(sheet))
 },[note,sheet,images])
 const submit=()=>{if(valid)apply([...others,note])}
 return <Dialog title={edit?'Text ändern':'Text einfügen'} close={close}>
  <div className="stack note-edit">
   <canvas className="card-image" ref={preview} width="800" height="480" role="img" aria-label="Position auf der Karte"/>
   <textarea aria-label="Kartentext" rows={2} maxLength={420} autoFocus placeholder="Schreib etwas …" value={note.text} onChange={e=>change({text:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey))submit()}}/>
   <div className="row between">
    <div className="segment"><button aria-pressed={!note.serif} onClick={()=>change({serif:false})}>Klar</button><button className="serif" aria-pressed={note.serif} onClick={()=>change({serif:true})}>Buch</button></div>
    <div className="segment">{(['left','center','right'] as const).map((align,i)=><IconButton key={align} label={['Links','Mittig','Rechts'][i]} aria-pressed={note.align===align} onClick={()=>change({align})}>{[<AlignLeft key={0}/>,<AlignCenter key={1}/>,<AlignRight key={2}/>][i]}</IconButton>)}</div>
   </div>
   <Palette value={note.color} change={color=>change({color})}/>
   <label className="slider">Grösse<input type="range" min="16" max="100" value={note.size} onChange={e=>change({size:Number(e.target.value)})}/><span>{note.size}</span></label>
   <label className="slider">Breite<input type="range" min="80" max="790" value={note.width} onChange={e=>change({width:Number(e.target.value)})}/><span>{Math.round(note.width)}</span></label>
   <div className="row between">
    <span>Position</span>
    <div className="row tight">
     <IconButton label="Nach links" onClick={()=>change({x:note.x-12})}><ArrowLeft/></IconButton>
     <IconButton label="Nach oben" onClick={()=>change({y:note.y-12})}><ArrowUp/></IconButton>
     <IconButton label="Nach unten" onClick={()=>change({y:note.y+12})}><ArrowDown/></IconButton>
     <IconButton label="Nach rechts" onClick={()=>change({x:note.x+12})}><ArrowRight/></IconButton>
    </div>
   </div>
   {note.text.trim()&&!valid&&<p className="error" role="alert">Der Text ist zu hoch. Mach ihn kleiner oder das Feld breiter.</p>}
   <div className="row buttons">
    {edit&&<button className="danger" onClick={()=>apply(others)}><Trash2/>Löschen</button>}
    <button className="primary grow" disabled={!valid} onClick={submit}>Fertig</button>
   </div>
  </div>
 </Dialog>
}
