import {useState} from 'react'
import {CalendarClock,Check,Clock,GalleryVerticalEnd,Mail,PenLine,Sticker,Search,Send,Trash2,X} from 'lucide-react'
import {call,imageUrl,message,readable,uid} from '../lib/client.ts'
import {stickerCatalog,categories,categoryKey,fallbackCategory,other,nameOf,swissTime,type Account,type Entry} from '../lib/model.ts'
import {Thumbnail} from './Thumbnail.tsx'
import {UploadSticker} from './StickerForm.tsx'
import {Dialog,IconButton,Month,Schedule} from './common.tsx'

type Picked={id:string;title:string;entry?:Entry}
type Props={account:Account;library:boolean;done:(note:string)=>void;copy:(id:string,title:string)=>Promise<boolean>;edit:(entry:Entry)=>void}
const folders=['Erhalten','Gesendet','Geplant']
const page=60
function status(entry:Entry,now:number,entries:Entry[]){
 const planned=entry.due>now
 const skipped=!planned&&!entry.shown&&entries.some(e=>e.kind==='post'&&e.author===entry.author&&e.due<=now&&e.due>entry.due)
 const waiting=now-entry.due>60000
 const Icon=planned?CalendarClock:entry.shown?Check:skipped?Mail:waiting?Clock:Send
 const label=planned?'Geplant':entry.onDisplay?'Auf dem Display':entry.shown?'Angezeigt':skipped?'Nur im Postfach':waiting?'Wartet auf Display':'Unterwegs'
 return <small className="post-status">
  <span>{entry.onDisplay?<span className="on-display" aria-hidden="true"/>:<Icon aria-hidden="true"/>}{label}</span>
  <time dateTime={new Date(entry.shown||entry.due).toISOString()}>{readable(entry.shown||entry.due,planned)}</time>
 </small>
}

export function StickerGrid({entries,open,disabled=false}:{entries:Entry[];open:(item:Picked)=>void;disabled?:boolean}){
 const [filter,select]=useState('Alle')
 const [query,search]=useState('')
 const custom=entries.filter(e=>e.kind==='motif').map(entry=>({id:entry.id,title:entry.title,entry,category:entry.category||fallbackCategory}))
 const all=[...custom,...stickerCatalog]
 const filters=['Alle',...categories(entries).filter(f=>all.some(v=>categoryKey(v.category)===categoryKey(f)))]
 const active=filters.includes(filter)?filter:'Alle'
 const items=all.filter(m=>(active==='Alle'||categoryKey(m.category)===categoryKey(active))&&categoryKey(m.title+' '+m.category).includes(categoryKey(query)))
 return <>
  <div className="filterbar">
   <div className="chips" role="group" aria-label="Kategorie">
    {filters.map(f=><button key={f} aria-pressed={active===f} onClick={()=>select(f)}>{f}</button>)}
   </div>
   <label className="search"><Search/><input type="search" aria-label="Sticker suchen" placeholder="Suchen" value={query} onChange={e=>search(e.target.value)}/>{query&&<IconButton label="Suche löschen" onClick={()=>search('')}><X/></IconButton>}</label>
  </div>
  <h2>Vorlagen</h2>
  <div className="grid">{items.map(item=><button key={item.id} className="tile" disabled={disabled} onClick={()=>open(item)}>
   <Thumbnail id={item.id} version={'entry' in item?item.entry.version:0}/>
   <span className="tile-caption">{item.title}</span>
   <small>{item.category}</small>
  </button>)}</div>
  {!items.length&&<div className="empty"><GalleryVerticalEnd/><h2>Kein Treffer</h2></div>}
 </>
}

export default function Collection({account,library,done,copy,edit}:Props){
 const {entries,me,time}=account
 const [revision,reset]=useState(0)
 const [filter,select]=useState('Erhalten')
 const [limit,more]=useState(page)
 const [day,choose]=useState(swissTime(time).slice(0,10))
 const [selected,pick]=useState<Picked>()
 const [action,change]=useState<'detail'|'schedule'|'delete'>('detail')
 const [error,notice]=useState('')
 const [request,setRequest]=useState('')
 const [busy,lock]=useState(false)
 const partner=nameOf(other(me))
 const plans=entries.filter(e=>e.kind==='post'&&e.due>time)
 const chosen=selected?.entry
 const latest=chosen&&entries.find(e=>e.id===chosen.id)
 const future=chosen&&chosen.due>time
 const mine=chosen&&chosen.author===me
 const source=filter==='Geplant'?plans.filter(e=>swissTime(e.due).startsWith(day)):entries.filter(e=>e.kind==='post'&&e.due<=time&&((e.author===me)===(filter==='Gesendet')))
 function close(){if(!busy){pick(undefined);change('detail');notice('')}}
 function open(item:Picked){setRequest(uid());pick(item);change('detail');notice('')}
 async function run(mode:'copy'|'post'|'delete'|'reschedule',due=0){
  if(!selected||busy)return
  lock(true);notice('')
  try{
   if(mode==='copy'){
    if(await copy(selected.id,selected.title))pick(undefined)
    return
   }
   if(mode==='post'){
    await call('publish',{request,phase:account.phase,title:selected.title,kind:'post',source:selected.id,due})
   }else if(chosen)await call(mode,{id:chosen.id,version:chosen.version,future:!!future,due})
   pick(undefined)
   done(mode==='delete'?'Gelöscht.':mode==='reschedule'?'Zeitpunkt geändert.':due?'Karte geplant.':'An '+partner+' gesendet.')
  }catch(e){notice(message(e))}finally{lock(false)}
 }
 const renderEntry=(entry:Entry)=><button key={entry.id} className="tile" onClick={()=>open({id:entry.id,title:entry.title,entry})}>
  <Thumbnail key={entry.version} id={entry.id} version={entry.version}/>
  <span className="tile-caption">{entry.title}</span>
  {status(entry,time,entries)}
 </button>
 return <main className="collection content">
  <div className="page-title">
   <div><h1>{library?'Unsere Sticker':'Post'}</h1><p>{library?'Direkt senden oder ins Bild einsetzen.':'Eure Karten und deine geplanten Überraschungen.'}</p></div>
   {library&&<UploadSticker account={account} saved={()=>{reset(n=>n+1);done('Sticker für euch beide gespeichert.')}}/>}
  </div>
  {library?<StickerGrid key={revision} entries={entries} open={open}/>:<>
  <div className="filterbar">
   <div className="chips" role="group" aria-label="Postfach">
    {folders.map(f=><button key={f} aria-pressed={filter===f} onClick={()=>{select(f);more(page);if(f==='Geplant'&&plans.length)choose(swissTime(plans[plans.length-1].due).slice(0,10))}}>{f}{f==='Geplant'&&plans.length?' ('+plans.length+')':''}</button>)}
   </div>
  </div>
  {filter==='Geplant'?<div className="plan-list">
   <div><Month day={day} choose={choose} entries={plans}/>
    {!!plans.length&&<div className="schedule-list">{[...plans].reverse().map(e=><button key={e.id} onClick={()=>choose(swissTime(e.due).slice(0,10))}><CalendarClock/>{readable(e.due,true)} · {e.title}</button>)}</div>}
   </div>
   <div>{source.length?<div className="grid">{source.map(renderEntry)}</div>:<div className="empty"><CalendarClock/><h2>An diesem Tag ist noch nichts geplant.</h2><p>Du kannst eine Zeichnung oder einen Sticker für später einplanen.</p></div>}</div>
  </div>:source.length?<>
   <div className="grid">{source.slice(0,limit).map(renderEntry)}</div>
   {source.length>limit&&<div className="row more"><button className="subtle" onClick={()=>more(limit+page)}>Mehr anzeigen</button></div>}
  </>:<div className="empty"><Mail/><h2>Hier ist noch keine Post.</h2></div>}
  </>}
  {selected&&<Dialog title={action==='delete'?'Wirklich löschen?':action==='schedule'?'Für '+partner+' planen':selected.title} close={close} wide={action==='detail'}>
   {action==='schedule'?<Schedule entries={entries} send={due=>void run(future?'reschedule':'post',due)} loading={busy} error={error} existing={future?chosen:undefined} now={time}/>:action==='delete'?<div className="stack">
    <p>{future?'Diese Karte wird nicht verschickt.':library?'Die Vorlage verschwindet für euch beide. Bereits verschickte Karten bleiben erhalten.':'Die Karte verschwindet aus beiden Postfächern. Das Display aktualisiert sich bei der nächsten Verbindung.'}</p>
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="row buttons"><button onClick={close}>Abbrechen</button><button className="danger" disabled={busy} onClick={()=>void run('delete')}>Löschen</button></div></div>:
   <div className="stack">
    <img className="card-image" src={imageUrl(selected.id,library?'original':'preview')} alt={selected.title}/>
    {library?<p className="muted">An {partner}</p>:latest&&status(latest,time,entries)}
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="row buttons wrap">
     {chosen&&(!library||mine)&&<IconButton label="Löschen" className="danger" onClick={()=>change('delete')}><Trash2/></IconButton>}
     <div className="grow"/>
     <button className="subtle" disabled={busy} onClick={()=>future?edit(chosen):void run('copy')}>{library?<><Sticker/>Als Sticker einfügen</>:<><PenLine/>{future?'Bearbeiten':'Weiterzeichnen'}</>}</button>
     {(library||future)&&<button className="subtle" disabled={busy} onClick={()=>change('schedule')}><CalendarClock/>{future?'Verschieben':'Planen'}</button>}
     {library&&<button className="primary" disabled={busy} onClick={()=>void run('post')}><Send/>Direkt senden</button>}
    </div>
   </div>}
  </Dialog>}
 </main>
}
