import {useEffect,useRef,useState,type ReactNode,type ButtonHTMLAttributes} from 'react'
import {Check,X,ChevronLeft,ChevronRight} from 'lucide-react'
import {ink,swatches,block} from '../lib/panel.ts'
import {paintPreview} from '../lib/drawing.ts'
import {swissTime,resolveLocal,type Entry} from '../lib/model.ts'
import {readable} from '../lib/client.ts'

export function IconButton({label,children,...props}:ButtonHTMLAttributes<HTMLButtonElement>&{label:string}){
 return <button type="button" aria-label={label} title={label} {...props} className={'icon '+(props.className||'')}>{children}</button>
}
export function Logo(){
 return <span className="brand" role="img" aria-label="eink2love">
  <img alt="" width="35" height="35" src="/icon.svg?v=2"/>
  <svg viewBox="0 0 279 48" aria-hidden="true">
   <g fill="none" stroke="#123e35" strokeWidth="7.55" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 29.5H29C29 21.5 24 16 16.8 16C9.6 16 4 21.8 4 30C4 38.3 9.5 44 17.6 44C22.1 44 25.2 42.6 27.4 40.4"/>
    <circle cx="42" cy="4.6" r="4.6" fill="#123e35" stroke="none"/>
    <path d="M42 16.5V43.5M55 43.5V16.5M55 28.5C55 21 60 16 67.5 16Q78.5 16 78.5 28V43.5M91.5 4.5V43.5M113.5 16.5L91.5 35M100 28L115 43.5"/>
    <path d="M130 14C132 7 136.5 4 143 4C150 4 155 8.5 155 15C155 22 149 26.5 143.5 31L129.5 43.5H156" stroke="#d94939"/>
    <path d="M169 4.5V43.5"/>
    <circle cx="196" cy="30" r="14"/>
    <path d="M217.5 16.5L229.8 43.5H230.8L243 16.5"/>
    <path transform="translate(246 0)" d="M4 29.5H29C29 21.5 24 16 16.8 16C9.6 16 4 21.8 4 30C4 38.3 9.5 44 17.6 44C22.1 44 25.2 42.6 27.4 40.4"/>
   </g>
  </svg>
 </span>
}
export function Dialog({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  const node=ref.current!
  node.showModal()
  return ()=>node.close()
 },[])
 return <dialog ref={ref} aria-label={title} className={wide?'wide':''} onCancel={e=>{e.preventDefault();close()}}>
  <div className="dialog-title"><h2>{title}</h2><IconButton label="Schliessen" onClick={close}><X/></IconButton></div>
  <div className="dialog-body">{children}</div>
 </dialog>
}
export function Palette({value,change}:{value:number;change:(n:number)=>void}){
 return <div className="palette" role="group" aria-label="Farbe">{ink.map((color,i)=>
  <IconButton key={i} label={swatches[i]} aria-pressed={value===i} onClick={()=>change(i)}>
   <span style={{backgroundColor:color,color:i===1||i===3?'#172f29':'white'}}>{value===i&&<Check size={17}/>}</span>
  </IconButton>)}</div>
}
export function CardView({pack}:{pack:Uint8Array}){
 const canvas=useRef<HTMLCanvasElement>(null)
 const [paper,setPaper]=useState(true)
 useEffect(()=>paintPreview(canvas.current!,block(pack,800),paper),[pack,paper])
 return <div className="preview-stack">
  <canvas ref={canvas} className="card-image" role="img" aria-label="Vorschau der fertigen Karte"/>
  <button type="button" className="link" onClick={()=>setPaper(!paper)}>{paper?'Helle Ansicht':'E-Paper simulieren'}</button>
 </div>
}
const iso=(date:Date)=>date.toISOString().slice(0,10)
export function Month({day,choose,entries,min=''}:{day:string;choose:(d:string)=>void;entries:Entry[];min?:string}){
 const [year,month]=day.split('-').map(Number)
 const first=new Date(Date.UTC(year,month-1,1,12))
 const offset=(first.getUTCDay()+6)%7
 const days=new Date(Date.UTC(year,month,0)).getUTCDate()
 const step=(n:number)=>iso(new Date(Date.UTC(year,month-1+n,1)))
 const marks=new Set(entries.map(v=>swissTime(v.due).slice(0,10)))
 return <div className="month">
  <div className="row between">
   <IconButton label="Vorheriger Monat" disabled={step(0)<=min} onClick={()=>choose(step(-1)<min?min:step(-1))}><ChevronLeft/></IconButton>
   <strong>{first.toLocaleDateString('de-CH',{month:'long',year:'numeric',timeZone:'UTC'})}</strong>
   <IconButton label="Nächster Monat" onClick={()=>choose(step(1))}><ChevronRight/></IconButton>
  </div>
  <div className="month-grid">
   {['Mo','Di','Mi','Do','Fr','Sa','So'].map(v=><small key={v}>{v}</small>)}
   {Array.from({length:offset},(_,i)=><span key={'x'+i}/>)}
   {Array.from({length:days},(_,i)=>{
    const date=day.slice(0,8)+String(i+1).padStart(2,'0')
    return <button type="button" key={date} disabled={date<min} aria-label={date+(marks.has(date)?' · geplant':'')} aria-pressed={date===day} className={marks.has(date)?'mark':''} onClick={()=>choose(date)}>{i+1}</button>
   })}
  </div>
 </div>
}
export function Schedule({entries,send,existing,loading,error,now}:{entries:Entry[];send:(n:number)=>void;existing?:Entry;loading:boolean;error:string;now:number}){
 const date=swissTime(existing?.due||now+3600000)
 const min=swissTime(now).slice(0,10)
 const [day,setDay]=useState(date.slice(0,10))
 const [time,setTime]=useState(date.slice(11,16))
 const [second,setSecond]=useState(false)
 const options=resolveLocal(day+'T'+time)
 const due=options[Number(second&&options.length===2)]
 const matching=entries.filter(e=>e.id!==existing?.id&&e.due>now&&swissTime(e.due).slice(0,10)===day)
 const conflict=matching.some(e=>Math.abs(e.due-due)<300000)
 const hint=!due?'Diese Uhrzeit gibt es nicht.':due<=now?'Bitte eine Zeit in der Zukunft wählen.':conflict?'Zwischen zwei Karten bitte fünf Minuten frei lassen.':''
 return <div className="stack">
  <Month day={day} choose={setDay} min={min} entries={entries.filter(e=>e.id!==existing?.id&&e.due>now)}/>
  <label className="row between">Uhrzeit in der Schweiz<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label>
  {options.length===2&&<label>Uhrumstellung<select value={second?'1':'0'} onChange={e=>setSecond(e.target.value==='1')}><option value="0">Sommerzeit (UTC+2)</option><option value="1">Winterzeit (UTC+1)</option></select></label>}
  {matching.map(e=><div className="planned" key={e.id}>{swissTime(e.due).slice(11)} · {e.title}</div>)}
  <p className="muted">{hint||'Freigabe ab '+readable(due,true)+'. Auf Akku kann das Bild später erscheinen.'}</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <button className="primary" disabled={!!hint||loading} onClick={()=>send(due)}>{loading?'Speichere …':existing?'Änderung speichern':'Planen'}</button>
 </div>
}
