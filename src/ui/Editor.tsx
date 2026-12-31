import {useCallback,useEffect,useRef,useState,type RefObject} from 'react'
import {ArrowLeft,ArrowRight,Sticker,Layers,ZoomIn,ZoomOut,Brush,CalendarClock,Check,Crop,Ellipsis,Expand,Eye,Eraser,GalleryVerticalEnd,Hand,Heart,Highlighter,ImagePlus,Image as ImageIcon,LoaderCircle,Minimize2,PenLine,Plus,Redo2,RotateCw,Send,SlidersHorizontal,SquarePen,Trash2,Type,Undo2,ArrowDown,ArrowUp,Download} from 'lucide-react'
import {recipient,nameOf,other,giftId,isBuiltIn,stickerCatalog,fallbackCategory,type Account,type Entry} from '../lib/model.ts'
import {base64,call,imageUrl,message,uid} from '../lib/client.ts'
import {ink} from '../lib/panel.ts'
import {loadDraft,saveDraft,initial,draftKey,type Draft} from '../lib/drafts.ts'
import {importPhoto,nativeImage,photoTypes} from '../lib/photo.ts'
import {context,empty,fitPose,framePose,loadFonts,movePicture,positionNote,surface,type Images,type Picture,type Pose,type Sheet,type Note,type Tool} from '../lib/drawing.ts'
import {exportCard} from '../lib/export.ts'
import {loadSticker,addSticker,positionSticker,replaceSticker} from '../lib/stickers.ts'
import {StickerGrid} from './Collection.tsx'
import {StickerForm,type StickerDetails} from './StickerForm.tsx'
import SaveCard from './SaveCard.tsx'
import Paper from './Paper.tsx'
import PhotoCrop from './PhotoCrop.tsx'
import NoteEditor from './NoteEditor.tsx'
import {CardView,Dialog,IconButton,Palette,Schedule} from './common.tsx'

const pens=[
 {id:'fine',label:'Fineliner',icon:PenLine},
 {id:'pen',label:'Pinsel',icon:Brush},
 {id:'marker',label:'Filzstift',icon:Highlighter},
 {id:'erase',label:'Radierer',icon:Eraser}
] as const
type Mode='stickers'|'crop'|'preview'|'schedule'|'share'|'menu'|'clear'|'options'|'pens'|'download'
interface Props{
 account:Account;edit?:Entry;focus:boolean;setFocus:(value:boolean)=>void
 touched:RefObject<boolean>;unsafe:(value:boolean)=>void
 done:(status:string,keepDraft?:boolean)=>void;cancel:()=>void;help:()=>void
}
export default function Editor(props:Props){
 const {me,phase,entries}=props.account
 const [start,setStart]=useState<Draft>()
 const [failed,setFailed]=useState(false)
 const [broken,setBroken]=useState(false)
 const [retry,setRetry]=useState(0)
 const key=draftKey(me,phase,props.edit?props.edit.id+'-'+props.edit.version:undefined)
 const seed=props.edit?.id||(phase===0?giftId:phase===2?entries.find(e=>e.kind==='post'&&e.author===recipient)?.id:undefined)
 useEffect(()=>{
  let alive=true
  loadDraft(key).then(async d=>{
   if(d)await Promise.all(d.sheet.stickers.map(s=>loadSticker(s.image)))
   if(alive)setStart(d||initial(empty(seed)))
  },()=>{
   if(alive){setFailed(true);setStart(initial(empty(seed)))}
  }).catch(()=>{if(alive)setBroken(true)})
  return ()=>{alive=false}
 },[key,seed,retry])
 if(broken)return <div className="loading"><p>Sticker konnte nicht geladen werden.</p><button onClick={()=>{setBroken(false);setRetry(retry+1)}}>Erneut versuchen</button></div>
 return start?<Studio {...props} start={start} storageKey={key} failed={failed}/>:<div className="loading"><LoaderCircle/></div>
}

function Studio({start,storageKey,failed,account,edit,focus,setFocus,touched,unsafe,done,cancel,help}:Props&{start:Draft;storageKey:string;failed:boolean}){
 const {me,phase,entries,time}=account
 const first=phase===0,opening=phase<4,partner=nameOf(other(me))
 const [draft,setDraft]=useState(start)
 const sheet=draft.sheet
 const undoList=useRef<Sheet[]>(start.inserted?[{...start.sheet,stickers:start.sheet.stickers.filter(s=>s.id!==start.inserted)}]:[]),redoList=useRef<Sheet[]>([])
 const [storageError,setStorageError]=useState(failed)
 const unread=useRef(failed),newest=useRef(start)
 const [hasInk,visible]=useState(false)
 const [tool,setTool]=useState<Tool>(first?'pen':start.inserted?'sticker':'fine')
 const [activeSticker,selectSticker]=useState(start.inserted)
 const selected=sheet.stickers.find(s=>s.id===activeSticker)??sheet.stickers.at(-1)
 const [sizes,setSizes]=useState({fine:3,pen:7,marker:15,erase:24})
 const [color,setColor]=useState(first?2:0)
 const [guide,setGuide]=useState(first)
 const [pencil,setPencil]=useState(false)
 const [left,setLeft]=useState(false)
 const {pictures}=sheet
 const [images,setImages]=useState<Images>(()=>new Map())
 const [activePhoto,selectPhoto]=useState(Math.max(0,pictures.length-1))
 const [sliding,slide]=useState<{picture:Picture;scale:number}>()
 const photoIndex=Math.min(activePhoto,pictures.length-1)
 const picture=pictures[photoIndex],image=images.get(picture?.source)
 const ready=pictures.every(p=>images.has(p.source))
 const [missing,setMissing]=useState(false)
 const [attempt,reload]=useState(0)
 const [text,setText]=useState<Note>()
 const [mode,setMode]=useState<Mode>()
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const locked=useRef(false)
 const [category,setCategory]=useState(fallbackCategory)
 const [packed,setPacked]=useState<Uint8Array>()
 const file=useRef<HTMLInputElement>(null)
 const replace=useRef(false)
 const id=pictures[0]?.source
 const pen=pens.find(p=>p.id===tool)
 const size=pen?sizes[pen.id]:7
 const canSend=ready&&!busy&&(opening?hasInk:!!pictures.length||hasInk||!!sheet.texts.length||!!sheet.stickers.length)
 const title=first?'Die beiden Otter':edit?.title||sheet.texts[0]?.text.trim().split('\n')[0].slice(0,64)||stickerCatalog.find(m=>m.id===id)?.title||entries.find(e=>e.id===id)?.title||sheet.stickers[0]?.title||(pictures.length?'Foto':'Zeichnung')
 useEffect(()=>{
  try{setPencil(localStorage.getItem('pencil-'+me)==='1');setLeft(localStorage.getItem('left-'+me)==='1')}catch{}
  void loadFonts().catch(()=>setError('Schrift lädt nicht. Bitte die Seite nochmals öffnen.'))
 },[me])
 useEffect(()=>{
  setMissing(false)
  const sources=new Set(pictures.map(p=>p.source))
  if(ready&&images.size===sources.size)return
  let alive=true
  Promise.all([...sources].map(async source=>{
   const src=typeof source==='string'?imageUrl(source,isBuiltIn(source)?'original':'preview'):source
   return [source,images.get(source)??await nativeImage(src)] as const
  })).then(entries=>{if(alive)setImages(new Map(entries))},()=>{if(alive)setMissing(true)})
  return ()=>{alive=false}
 },[pictures,images,ready,attempt])
 useEffect(()=>{
  unsafe(storageError)
  return ()=>unsafe(false)
 },[storageError,unsafe])
 useEffect(()=>()=>{touched.current=false},[touched])
 const keep=useCallback(async()=>{
  if(unread.current){
   // The stored drawing could not be read at the start. Look again before the first save would replace it.
   const stored=(await loadDraft(storageKey))?.sheet
   if(stored)await Promise.all(stored.stickers.map(s=>loadSticker(s.image)))
   if(!unread.current)return
   unread.current=false
   if(stored){
    const {pictures,lines,texts,stickers}=newest.current.sheet
    undoList.current=[stored];redoList.current=[]
    newest.current=initial({
     pictures:[...stored.pictures,...pictures.filter(p=>typeof p.source!=='string')],
     lines:[...stored.lines,...lines],texts:[...stored.texts,...texts],stickers:[...stored.stickers,...stickers]
    })
    selectPhoto(index=>index+stored.pictures.length)
    setDraft(newest.current);setPacked(undefined)
   }
  }
  await saveDraft(storageKey,newest.current)
 },[storageKey])
 const put=useCallback((next:Sheet)=>{
  touched.current=true
  newest.current=initial(next)
  setDraft(newest.current);setPacked(undefined);setError('')
  void keep().then(()=>setStorageError(false),()=>setStorageError(true))
 },[keep,touched])
 const commit=useCallback((next:Sheet)=>{
  if(locked.current)return
  undoList.current.push(sheet)
  if(undoList.current.length>80)undoList.current.shift()
  redoList.current=[]
  put(next)
 },[put,sheet])
 const travel=useCallback((redo=false)=>{
  if(locked.current)return
  const stack=redo?redoList:undoList
  const next=stack.current.pop()
  if(!next)return
  ;(redo?undoList:redoList).current.push(sheet)
  if(!next.pictures.length&&tool==='photo'||!next.stickers.length&&tool==='sticker')setTool('fine')
  put(next)
 },[sheet,put,tool])
 function changeColor(n:number){
  setColor(n)
  if(!pen||tool==='erase')setTool(first?'pen':'fine')
 }
 function close(){if(!locked.current){setMode(undefined);setError('')}}
 function addText(note?:Note,x=400,y=first?72:220){
  const width=Math.min(440,Math.max(160,(800-Math.abs(400-x)*2)))
  setText(note||positionNote({id:uid(),x:x-width/2,y:y-24,width,size:36,color,serif:false,align:'center',text:''},context(surface())))
 }
 function toggleTool(id:Tool){
  if(id==='text'&&!sheet.texts.length||id==='text'&&tool==='text')addText()
  setTool(id)
 }
 function pose(next:Pose,fill=false){
  if(!image)return
  commit({...sheet,pictures:movePicture(pictures,photoIndex,framePose(image,next,fill).pose)})
 }
 const pos=picture?.pose||fitPose
 // React's onChange fires throughout a drag. The native change saves once on release.
 const scale=tool==='photo'&&sliding?.picture===picture?sliding?.scale:undefined
 const canvasSheet=scale===undefined?sheet:{...sheet,pictures:movePicture(pictures,photoIndex,{...pos,scale})}
 function nudge(dx:number,dy:number){pose({...pos,x:pos.x+dx,y:pos.y+dy})}
 function choosePhoto(replaceCurrent=false){
  replace.current=replaceCurrent
  file.current?.click()
 }
 async function addPhoto(chosen?:File,replaceCurrent=false){
  if(!chosen||opening||locked.current)return
  try{
   locked.current=true;setBusy(true);setError('')
   const source=await importPhoto(chosen)
   const next=[...pictures]
   const index=replaceCurrent&&picture?photoIndex:pictures.length
   if(index===pictures.length)next.push({source,pose:index?{...fitPose,x:pos.x<=400?600:200,scale:.5}:undefined})
   else next[index]={source,pose:next.length>1?{...pos,turn:0,crop:undefined}:undefined}
   locked.current=false
   commit({...sheet,pictures:next});selectPhoto(index)
   setTool('photo');setMode(undefined)
  }catch(e){setError(message(e))}finally{locked.current=false;setBusy(false);if(file.current)file.current.value=''}
 }
 function removePhoto(){
  const next=pictures.filter((_,i)=>i!==photoIndex)
  commit({...sheet,pictures:next})
  if(!next.length)setTool('fine')
 }
 async function insertSticker(item:{id:string;title:string}){
  if(locked.current)return
  locked.current=true;setBusy(true);setError('')
  try{
   const next=await addSticker(sheet,item.id,item.title)
   locked.current=false
   commit(next);selectSticker(next.stickers.at(-1)!.id)
   setTool('sticker');setMode(undefined)
  }catch(e){setError(message(e))}finally{locked.current=false;setBusy(false)}
 }
 function adjustSticker(dx:number,dy:number,ratio=1){
  if(!selected)return
  const moved=positionSticker(selected,selected.x+dx,selected.y+dy,ratio)
  commit({...sheet,stickers:replaceSticker(sheet.stickers,moved)})
 }
 function removeSticker(){
  const stickers=sheet.stickers.filter(s=>s!==selected)
  commit({...sheet,stickers})
  selectSticker(stickers.at(-1)?.id)
  if(!stickers.length)setTool('fine')
 }
 async function act(action:'preview'|'send'|'schedule'|StickerDetails,due=0){
  if(!canSend||locked.current)return
  locked.current=true;setBusy(true);setError('')
  try{
   const bytes=packed||await exportCard(sheet,images)
   setPacked(bytes)
   if(action==='preview'){setMode('preview');return}
   if(edit){
    await call('reschedule',{id:edit.id,version:edit.version,due,future:true,data:base64(bytes)})
   }else{
    const motif=typeof action==='object'?action:undefined
    await call('publish',{request:draft.request+(motif?'-motif':''),phase,due,kind:motif?'motif':'post',title:motif?.title??title,category:motif?.category,data:base64(bytes)})
    if(motif){
     setMode(undefined);setCategory(motif.category);put(sheet);done('Sticker für euch beide gespeichert.',true);return
    }
   }
   if(!unread.current)await saveDraft(storageKey).catch(()=>setStorageError(true))
   setMode(undefined);setFocus(false)
   done(edit?'Geplante Karte geändert.':due?'Karte geplant.':'An '+partner+' gesendet.')
  }catch(e){setError(message(e))}
  finally{locked.current=false;setBusy(false)}
 }
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(document.querySelector('dialog[open]')||e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();travel(e.shiftKey);return}
   if(opening||e.metaKey||e.ctrlKey||e.altKey)return
   if(e.key==='Escape'){setFocus(false);setTool('fine')}
   const current=({b:'pen',p:'fine',e:'erase',t:'text',h:'pan',m:'marker'} as Record<string,Tool>)[e.key.toLowerCase()]
   if(current&&!e.repeat)toggleTool(current)
   if(e.key==='f')setFocus(!focus)
   if(tool==='sticker'&&['Backspace','Delete'].includes(e.key)){e.preventDefault();removeSticker()}
   if(tool==='photo'&&['Backspace','Delete'].includes(e.key)){e.preventDefault();removePhoto()}
   if((tool==='photo'||tool==='sticker')&&e.key.startsWith('Arrow')){
    const move=tool==='sticker'?adjustSticker:nudge
    e.preventDefault();move(e.key==='ArrowLeft'?-5:e.key==='ArrowRight'?5:0,e.key==='ArrowUp'?-5:e.key==='ArrowDown'?5:0)
   }
  }
  window.addEventListener('keydown',key)
  return ()=>window.removeEventListener('keydown',key)
 })
 const penTray=<div className="pen-tray">{pens.map(({id,label,icon:Icon})=>
  <IconButton key={id} aria-pressed={tool===id} label={label} onClick={()=>{setTool(id);if(mode==='pens')close()}}><Icon/><span>{label}</span></IconButton>
 )}</div>
 const resize=pen?<label className="size-slider" title={'Strichstärke '+size}>
   <span className="dot-holder"><i style={{width:Math.min(32,size),height:Math.min(32,size),background:tool==='erase'?'#66776e':ink[color]}}/></span>
   <input type="range" aria-label="Strichstärke" min="2" max="40" value={size} onChange={e=>setSizes({...sizes,[pen.id]:Number(e.target.value)})}/><small>{size}</small>
  </label>:null
 const photoTools=<div className="photo-tools picture-tools">
  <div className="photo-row">
   <IconButton label="Weiteres Foto hinzufügen" onClick={()=>choosePhoto()} disabled={busy}><Plus/></IconButton>
   <IconButton label="Foto zuschneiden" onClick={()=>setMode('crop')} disabled={!image||busy}><Crop/></IconButton>
   <IconButton label="Foto drehen" onClick={()=>pose({...pos,turn:(pos.turn+90)%360})}><RotateCw/></IconButton>
   <label className="size-slider"><input aria-label="Bildgrösse" type="range" min=".15" max={image?Math.max(5,framePose(image,pos).cover):5} step=".01" value={scale??pos.scale}
    onInput={e=>slide({picture,scale:e.currentTarget.valueAsNumber})}
    ref={input=>{if(input)input.onchange=()=>{slide(undefined);if(input.valueAsNumber!==pos.scale)pose({...pos,scale:input.valueAsNumber})}}}
    onPointerCancel={()=>slide(undefined)} onBlur={()=>slide(undefined)}/></label>
   {pictures.length>1&&<IconButton label="Nächstes Foto" className="next-photo" onClick={()=>selectPhoto((photoIndex+1)%pictures.length)}><Layers/><span aria-live="polite">{photoIndex+1}/{pictures.length}</span></IconButton>}
   <IconButton label="Foto entfernen" className="danger" onClick={removePhoto}><Trash2/></IconButton>
   <IconButton label="Fertig" onClick={()=>setTool('fine')}><Check/></IconButton>
  </div>
  <div className="photo-row">
   <button onClick={()=>pose({...fitPose,turn:pos.turn,crop:pos.crop})}>Einpassen</button>
   <button onClick={()=>pose({...pos,x:400,y:240},true)}>Füllen</button>
   <IconButton label="Bild nach links" onClick={()=>nudge(-16,0)}><ArrowLeft/></IconButton>
   <IconButton label="Bild nach oben" onClick={()=>nudge(0,-16)}><ArrowUp/></IconButton>
   <IconButton label="Bild nach unten" onClick={()=>nudge(0,16)}><ArrowDown/></IconButton>
   <IconButton label="Bild nach rechts" onClick={()=>nudge(16,0)}><ArrowRight/></IconButton>
  </div>
 </div>
 const stickerTools=selected&&<div className="photo-tools sticker-tools">
  <IconButton label="Weiteren Sticker einfügen" onClick={()=>setMode('stickers')}><Plus/></IconButton>
  <IconButton label="Sticker verkleinern" onClick={()=>adjustSticker(0,0,.82)}><ZoomOut/></IconButton>
  <IconButton label="Sticker vergrössern" onClick={()=>adjustSticker(0,0,1.22)}><ZoomIn/></IconButton>
  {sheet.stickers.length>1&&<IconButton label="Nächster Sticker" onClick={()=>selectSticker(sheet.stickers[(sheet.stickers.indexOf(selected)+1)%sheet.stickers.length].id)}><Layers/></IconButton>}
  <IconButton label="Sticker entfernen" className="danger" onClick={removeSticker}><Trash2/></IconButton>
  <IconButton label="Fertig" onClick={()=>setTool('fine')}><Check/></IconButton>
 </div>
 const errors=<>{error&&<p role="alert" className="error">{error}</p>}</>
 return <main className={'studio '+(first?'first ':'')+(left?'left-hand ':'')+(focus?'focus ':'')+(opening?'opening ':'')+(tool==='photo'||tool==='sticker'?'adjust-photo':'')}
  onPointerDownCapture={()=>{touched.current=true}} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(!mode&&!text)void addPhoto(e.dataTransfer.files[0])}}>
  <input hidden ref={file} type="file" accept={photoTypes} onChange={e=>void addPhoto(e.target.files?.[0],replace.current)}/>
  <div className="studio-top">
   {edit&&<IconButton label="Zurück zur Planung" onClick={cancel}><ArrowLeft/></IconButton>}
   {opening?<div className="studio-heading guided-heading" aria-live="polite">
    <span className="guide-step">{hasInk?'2':'1'} von 2</span>
    <h1>{hasInk?'Schick dein Bild an '+partner+'.':first?(guide?'Zeichne das Herz nach.':'Zeichne ein Herz dazu.'):'Zeichne etwas dazu.'}</h1>
   </div>:<div className="studio-heading"><h1>{edit?'Karte ändern':'An '+partner}</h1></div>}
   <div className="row tight undo-group">
    <IconButton label="Rückgängig" onClick={()=>travel()} disabled={!undoList.current.length||busy}><Undo2/></IconButton>
    <IconButton label="Wiederholen" onClick={()=>travel(true)} disabled={!redoList.current.length||busy}><Redo2/></IconButton>
   </div>
   <div className="row tight studio-actions">
    {first&&<IconButton label="Herzhilfe" aria-pressed={guide} onClick={()=>setGuide(!guide)}><Heart/></IconButton>}
    {!opening&&<><IconButton label={focus?'Werkzeuge zeigen':'Mehr Platz'} onClick={()=>setFocus(!focus)}>{focus?<Minimize2/>:<Expand/>}</IconButton>
    <IconButton label="Weitere Optionen" onClick={()=>setMode('menu')}><Ellipsis/></IconButton></>}
   </div>
  </div>
  <div className="studio-body">
   {!opening&&<div className="toolbox">
    {penTray}
    <IconButton label="Text" aria-pressed={tool==='text'} onClick={()=>toggleTool('text')}><Type/><span>Text</span></IconButton>
    {!first&&<IconButton label={picture?'Bild anpassen':'Foto hinzufügen'} aria-pressed={tool==='photo'} onClick={()=>{if(picture)setTool('photo');else choosePhoto()}}>
     {picture?<ImageIcon/>:<ImagePlus/>}<span>{picture?'Bild':'Foto'}</span></IconButton>}
    {!opening&&<IconButton label={selected?'Sticker bearbeiten':'Sticker einfügen'} aria-pressed={tool==='sticker'} onClick={()=>{if(selected)setTool('sticker');else setMode('stickers')}}><Sticker/><span>Sticker</span></IconButton>}
    <IconButton label="Verschieben" aria-pressed={tool==='pan'} onClick={()=>setTool('pan')}><Hand/><span>Ansicht</span></IconButton>
    <IconButton className="compact-only" label="Farbe und Stärke" onClick={()=>setMode('pens')}><i className="current-color" style={{background:ink[color]}}/></IconButton>
   </div>}
   <div className="paper-host">
    <Paper sheet={canvasSheet} {...{images,photoIndex,selectPhoto,tool,color,first,guide,commit,visible,size,selected,selectSticker}} pencil={!opening&&pencil} focus={focus||opening} editText={addText}/>
    {!ready&&<div className="paper-loading">{missing?<div className="stack"><p>Bild konnte nicht geladen werden.</p><button onClick={()=>reload(attempt+1)}>Erneut versuchen</button></div>:<LoaderCircle className="spin"/>}</div>}
    {busy&&<div className="paper-loading"><LoaderCircle className="spin"/>Karte vorbereiten …</div>}
    <div className="studio-messages">
     {storageError&&<div role="alert" className="error">Lokales Sichern fehlgeschlagen. <button className="link" onClick={()=>setMode('download')}>Bild sichern</button></div>}
     {!mode&&errors}
     {tool==='text'&&!text&&<div className="text-tip">Zum Ändern antippen, zum Verschieben ziehen. <button className="link" onClick={()=>addText()}>Text hinzufügen</button></div>}
    </div>
   </div>
   {!opening&&<div className="paintbox">
    {tool==='sticker'?stickerTools:tool==='photo'?photoTools:<><Palette value={color} change={changeColor}/>{resize}</>}
   </div>}
  </div>
  <div className="studio-bottom">
   {!opening&&!edit&&<IconButton label="Neues Blatt" onClick={()=>setMode('clear')}><SquarePen/><span>Neu</span></IconButton>}
   {opening&&<button className="guide-pen" onClick={()=>setMode('pens')}><i className="current-color" style={{background:ink[color]}}/>{pen?.label}</button>}
   <div className="grow"/>
   <button className="subtle preview-button" title="Vorschau" aria-label="Vorschau" disabled={!canSend} onClick={()=>void act('preview')}><Eye/><span>Vorschau</span></button>
   {!opening&&!edit&&<button className="subtle" aria-label="Für später planen" onClick={()=>setMode('schedule')} disabled={!canSend}><CalendarClock/><span>Planen</span></button>}
   <button className="primary send" disabled={!canSend} onClick={()=>edit?setMode('schedule'):void act('send')}>
    {busy?<LoaderCircle className="spin"/>:edit?<Check/>:<Send/>}{edit?'Ändern':opening?'An '+partner+' senden':'Senden'}
   </button>
  </div>
  {text&&<NoteEditor initial={text} sheet={sheet} images={images} close={()=>{setText(undefined);if(!sheet.texts.length)setTool('fine')}} apply={notes=>{
   setText(undefined);commit({...sheet,texts:notes});setTool('text')
  }}/>}
  {mode==='crop'&&image&&<PhotoCrop image={image} pose={pos} close={close} apply={crop=>{pose({...pos,crop});close()}}/>}
  {mode==='stickers'&&<Dialog title="Sticker einfügen" close={close} wide>
   {errors}
   <div className="collection sticker-picker"><StickerGrid entries={entries} open={item=>void insertSticker(item)} disabled={busy}/></div>
  </Dialog>}
  {mode==='pens'&&<Dialog title="Stift" close={close}><div className="stack">{penTray}<Palette value={color} change={changeColor}/>{resize}<button className="primary" onClick={close}>Fertig</button></div></Dialog>}
  {mode==='menu'&&<Dialog title="Deine Karte" close={close}><div className="menu-list">
   {!first&&<button onClick={()=>choosePhoto()}><ImagePlus/>Foto hinzufügen</button>}
   {picture&&<button onClick={()=>choosePhoto(true)}><ImageIcon/>Bild ersetzen</button>}
   {tool==='text'&&<button onClick={()=>{close();addText()}}><Plus/>Text hinzufügen</button>}
   {!opening&&!edit&&<button disabled={!canSend} onClick={()=>setMode('share')}><GalleryVerticalEnd/>Als gemeinsamen Sticker speichern</button>}
   <button onClick={()=>setMode('download')} disabled={!canSend}><Download/>Auf diesem Gerät sichern</button>
   <button onClick={()=>setMode('options')}><SlidersHorizontal/>Zeichnen einrichten</button>
   <button onClick={()=>{close();help()}}><Heart/>Hilfe und Einführung</button>
   <button onClick={()=>setMode('clear')} className="danger"><Trash2/>{opening?'Eigene Striche und Text löschen':'Neues Blatt'}</button>
   {errors}
  </div></Dialog>}
  {mode==='options'&&<Dialog title="Zeichnen einrichten" close={close}><div className="stack">
   <label className="check"><input type="checkbox" checked={pencil} onChange={e=>{setPencil(e.target.checked);try{localStorage.setItem('pencil-'+me,Number(e.target.checked).toString())}catch{}}}/>Nur mit Stift oder Maus zeichnen</label>
   <p className="muted">Zwei Finger verschieben und vergrössern das Blatt weiterhin.</p>
   <label className="check"><input type="checkbox" checked={left} onChange={e=>{setLeft(e.target.checked);try{localStorage.setItem('left-'+me,Number(e.target.checked).toString())}catch{}}}/>Werkzeuge im Querformat rechts</label>
   <button className="primary" onClick={close}>Fertig</button>
  </div></Dialog>}
  {mode==='clear'&&<Dialog title={opening?'Noch einmal anfangen?':'Neues Blatt?'} close={close}>
   <p>Du kannst diesen Schritt mit «Rückgängig» zurücknehmen.</p>
   <div className="row buttons"><button onClick={close}>Abbrechen</button><button className="primary" onClick={()=>{commit(empty(opening&&typeof id==='string'?id:undefined));setTool(first?'pen':'fine');close()}}>Neu anfangen</button></div>
  </Dialog>}
  {mode==='share'&&<Dialog title="Gemeinsamer Sticker" close={close}>
   <StickerForm entries={entries} initialCategory={category} defaultName={title} disabled={busy} save={details=>void act(details)}>
    <p className="muted">{partner} kann den Sticker direkt senden oder ins Bild einsetzen. Dein Entwurf bleibt bearbeitbar.</p>
    {errors}
   </StickerForm>
  </Dialog>}
  {mode==='download'&&<SaveCard sheet={sheet} images={images} close={close}/>}
  {mode==='preview'&&packed&&<Dialog title={'Vorschau · An '+partner} close={close} wide>
   <div className="stack">
    <CardView pack={packed}/>
    <p className="muted">800 × 480 Pixel · Sechs Farben. Das Papier wirkt je nach Licht etwas anders.</p>
    {errors}
    <div className="row buttons"><button onClick={close} disabled={busy}>Weiterzeichnen</button>
     <button className="primary" onClick={()=>edit?setMode('schedule'):void act('send')} disabled={busy}><Send/>{edit?'Ändern':opening?'An '+partner+' senden':'Senden'}</button>
    </div>
   </div>
  </Dialog>}
  {mode==='schedule'&&<Dialog title={'Für '+partner+' planen'} close={close}>
   <Schedule entries={entries} send={due=>void act('schedule',due)} existing={edit} loading={busy} error={error} now={time}/>
  </Dialog>}
 </main>
}
