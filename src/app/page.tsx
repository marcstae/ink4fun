'use client'

import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowRight,BookHeart,Check,CircleHelp,Eye,EyeOff,Heart,LayoutGrid,LoaderCircle,LogOut,Mail,Monitor,PenLine,RefreshCw,X} from 'lucide-react'
import Help from '../ui/Help.tsx'
import Editor from '../ui/Editor.tsx'
import {HeartGuide} from '../ui/Paper.tsx'
import {syncThumbnails} from '../ui/Thumbnail.tsx'
import Collection from '../ui/Collection.tsx'
import Display,{powerLabel} from '../ui/Display.tsx'
import {Dialog,IconButton,Logo} from '../ui/common.tsx'
import {AppError,call,imageUrl,message,sending} from '../lib/client.ts'
import {draftKey,initial,loadDraft,saveDraft} from '../lib/drafts.ts'
import {empty} from '../lib/drawing.ts'
import {addSticker} from '../lib/stickers.ts'
import {isPerson,sender,recipient,nameOf,other,type Account,type Entry} from '../lib/model.ts'

const tabs=[{id:'studio',name:'Zeichnen',icon:PenLine},{id:'library',name:'Sticker',icon:BookHeart},{id:'post',name:'Post',icon:Mail},{id:'widgets',name:'Widgets',icon:LayoutGrid},{id:'display',name:'Display',icon:Monitor}] as const
type Tab=(typeof tabs)[number]['id']

function Login({signed,problem}:{signed:()=>Promise<void>;problem:string}){
 const [error,fail]=useState('')
 const [busy,lock]=useState(false)
 const [visible,reveal]=useState(false)
 const [remote,setRemote]=useState<boolean>()
 useEffect(()=>{
  if(new URLSearchParams(location.search).has('anmeldung')){
   fail('Anmeldung fehlgeschlagen. Bitte nochmals versuchen.')
   history.replaceState(null,'','/')
  }
  call<{pocketId:boolean}>('auth').then(data=>setRemote(data.pocketId)).catch(e=>fail(message(e)))
 },[])
 async function login(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const data=new FormData(e.currentTarget)
  const user=String(data.get('user')).trim().toLowerCase()
  lock(true);fail('');reveal(false)
  try{
   if(!isPerson(user))throw new Error('Name oder Passwort stimmt nicht.')
   await call('login',{user,password:data.get('password')})
   await signed()
  }catch(e){fail(message(e))}finally{lock(false)}
 }
 return <main className="login">
  <div className="login-pair">
   <section className="postcard">
    <Logo/>
    <div className="postcard-art">
     <div className="postmark" aria-hidden="true"><Heart size={25} fill="currentColor"/><span>24</span></div>
     <img src="/otter.webp" alt="Zwei Otter halten sich an den Pfoten."/>
    </div>
    <h1>Post für zwei.</h1>
    <p>Was du hier zeichnest, erscheint auf dem anderen Display.</p>
   </section>
   <section className="signin">
    <form onSubmit={login} className="stack">
     <h2>Schön, bist du da.</h2>
     {remote===false&&<>
      <label>Name<input type="text" name="user" autoComplete="username" autoCorrect="off" spellCheck={false} placeholder="Dein Vorname" maxLength={30} required/></label>
      <div className="password">
       <label>Passwort<input type={visible?'text':'password'} name="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Dein Zugang" required maxLength={256}/></label>
       <IconButton label={visible?'Passwort verbergen':'Passwort anzeigen'} onClick={()=>reveal(!visible)}>{visible?<EyeOff/>:<Eye/>}</IconButton>
      </div>
     </>}
     {(error||problem)&&<p className="error" role="alert">{error||problem}</p>}
     {remote===undefined?<button type="button" className="subtle" onClick={()=>location.reload()}>{error?'Erneut versuchen':'Lädt …'}</button>:
      remote?<button type="button" className="primary" onClick={()=>location.assign('/api/pocket-id')}>Mit Pocket ID anmelden<ArrowRight/></button>:
      <button type="submit" className="primary" disabled={busy}>{busy?'Anmelden …':'Anmelden'}<ArrowRight/></button>}
    </form>
   </section>
  </div>
 </main>
}
function Welcome({account,begin}:{account:Account;begin:()=>void}){
 const {me,phase,entries}=account
 const first=phase===0&&me===recipient
 const waiting=phase===0&&me===sender
 const latest=entries.find(e=>e.kind==='post')
 const title=first?'Hoi '+nameOf(recipient)+'.':waiting?'Bereit für '+nameOf(recipient)+'?':'Post von '+nameOf(recipient)+'.'
 const description=first?'Zwischen den Ottern fehlt ein Herz. Zeichne es dazu und schick das Bild an '+nameOf(sender)+'.':waiting?'Dein Display bleibt weiss, bis '+nameOf(recipient)+' die erste Karte schickt.':
  'Zeichne etwas dazu und schick das Bild zurück an '+nameOf(recipient)+'.'
 return <main className="welcome">
  <article>
   <div className="intro-art">{latest?<img src={imageUrl(latest.id)} alt="Eure gerade verschickte Karte"/>:<div className="gift-picture"><img src="/otter.webp" alt="Zwei Otter mit Platz für ein Herz"/>{first&&<HeartGuide/>}</div>}</div>
   <div className="intro-text">
    {first&&<p className="eyebrow">Töörlii Nummer 24 <span aria-label="Herz">❤️</span></p>}
    <h1>{title}</h1><p>{description}</p>
    {waiting&&<div className="ready-list">
     <span className={account.ready?'ok':''}>{account.ready?<Check/>:<RefreshCw/>}{account.ready?'Beide Displays sind bereit.':'Warte, bis beide Displays bereit sind.'}</span>
     {!account.ready&&<small>Zum Aufwecken an beiden Displays kurz links drücken. Nach drei schnellen Bildwechseln gibt es eine Pause von drei Minuten.</small>}
     {!!account.device.seen&&<small>Dein Display · {powerLabel(account)}</small>}
    </div>}
    {!waiting&&<button className="primary" onClick={begin}>{first?'Herz zeichnen':'Weiterzeichnen'}<ArrowRight/></button>}
    {first&&<span className="signature">Made with love by {nameOf(sender)}</span>}
   </div>
  </article>
 </main>
}

// The page carries the ID of the release that delivered it. Reload at most once for each release.
const outdated=(build:string|undefined)=>build!==document.documentElement.dataset.build&&sessionStorage.getItem('build')!==String(build)
let reloading=false
function renew(build:string){
 reloading=true
 sessionStorage.setItem('build',build)
 location.reload()
}

export default function Home(){
 const [account,setAccount]=useState<Account|null|undefined>()
 const [problem,fail]=useState('')
 const [notice,say]=useState('')
 const [tab,select]=useState<Tab>('studio')
 const [focus,setFocus]=useState(false)
 const [edit,setEdit]=useState<Entry>()
 const [version,fresh]=useState(0)
 const [started,begin]=useState(false)
 const [dialog,setDialog]=useState<'help'|'profile'|'skip'>()
 const [offline,setOffline]=useState(false)
 const [leaving,leave]=useState<Tab>()
 const [update,setUpdate]=useState('')
 const [unsafe,setUnsafe]=useState(false)
 const unsaved=useRef(false),touched=useRef(false),loading=useRef(false)
 const seq=useRef(0),prior=useRef<number|undefined>(undefined)
 const refresh=useCallback(async()=>{
  // The new page can take a while. Until then no answer may reach the old one.
  if(reloading)return
  const ticket=++seq.current
  loading.current=true
  try{
   const next=await call<Account>('state')
   if(seq.current!==ticket||reloading)return
   const old=outdated(next.build)
   if(old){
    // Releases before December 2026 send no ID.
    const build=String(next.build)
    if(!sending()&&!unsaved.current&&!touched.current&&!document.querySelector('.toast,dialog[open]'))return renew(build)
    setUpdate(build)
   }
   if(prior.current!==undefined&&prior.current!==next.phase){
    begin(false);setFocus(false)
    if(next.phase===0){select('studio');setEdit(undefined);setDialog(undefined)}
   }
   prior.current=next.phase;fail('');setOffline(false)
   // Another release can send data this page does not know. Until the reload only the clock and the phase go on.
   if(old)setAccount(a=>a&&{...a,time:next.time,phase:next.phase})
   else{syncThumbnails(next);setAccount(next)}
  }catch(e){
   if(seq.current!==ticket)return
   if(e instanceof AppError&&e.status===401){
    syncThumbnails()
    setAccount(null);prior.current=undefined;setDialog(undefined);setFocus(false);begin(false);setEdit(undefined);select('studio');fail('')
   }else{
    setOffline(true);fail(message(e))
    // The server refuses this session for good. Only a new sign-in helps.
    if(e instanceof AppError&&e.status>=400&&e.status<500&&e.status!==429)setAccount(a=>a===undefined?null:a)
   }
  }finally{if(seq.current===ticket)loading.current=false}
 },[])
 useEffect(()=>{
  void refresh()
  const wake=()=>{if(!document.hidden)void refresh()}
  const offline=()=>setOffline(true)
  window.addEventListener('online',wake);window.addEventListener('offline',offline);document.addEventListener('visibilitychange',wake)
  if('serviceWorker' in navigator&&process.env.NODE_ENV==='production')navigator.serviceWorker.register('/sw.js').catch(()=>{})
  return ()=>{window.removeEventListener('online',wake);window.removeEventListener('offline',offline);document.removeEventListener('visibilitychange',wake)}
 },[refresh])
 useEffect(()=>{
  if(account===null)return
  // On a slow network the next poll waits for the running one. Otherwise no answer would ever count.
  const interval=setInterval(()=>{if(!document.hidden&&!loading.current)void refresh()},account?.phase!==4?3500:tab==='studio'||tab==='library'?15000:5000)
  return ()=>clearInterval(interval)
 },[account===null,account?.phase,refresh,tab])
 useEffect(()=>{
  if(!notice)return
  const t=setTimeout(()=>say(''),4400)
  return ()=>clearTimeout(t)
 },[notice])
 if(account===undefined)return <div className="loading"><Logo/><LoaderCircle className="spin"/>
  {problem&&<div className="stack"><p role="alert">{problem}</p><button className="subtle" onClick={()=>void refresh()}>Erneut versuchen</button></div>}
 </div>
 if(!account)return <Login signed={refresh} problem={problem}/>
 const gift=account.phase<4
 const drawing=gift?started:tab==='studio'
 function go(next:Tab){
  setEdit(undefined);select(next);setFocus(false)
 }
 async function openCopy(id:string,title:string){
  const key=draftKey(account!.me,4)
  const existing=await loadDraft(key)
  if(tab==='library'){
   const sheet=await addSticker(existing?.sheet||empty(),id,title)
   await saveDraft(key,{...initial(sheet),inserted:sheet.stickers.at(-1)?.id})
  }else{
   if(existing&&(existing.sheet.pictures.length||existing.sheet.lines.length||existing.sheet.texts.length||existing.sheet.stickers.length)&&!confirm('Deinen aktuellen Entwurf durch diese Kopie ersetzen?'))return false
   await saveDraft(key,initial(empty(id)))
  }
  go('studio');fresh(n=>n+1);return true
 }
 function finish(status:string,keepDraft=false){
  say(status)
  if(!keepDraft){
   if(edit)go('post')
   if(!gift)fresh(n=>n+1)
  }
  void refresh()
 }
 async function action(path:'logout'|'skip'){
  try{
   await call(path,path==='skip'?{phase:account!.phase}:{})
   setDialog(undefined);setFocus(false);begin(false)
   if(path==='logout'){syncThumbnails();go('studio');prior.current=undefined}
   await refresh()
  }catch(e){say(message(e))}
 }
 const help=()=>setDialog('help')
 const close=()=>setDialog(undefined)
 return <div className={'app '+(drawing?'is-editor ':'')+(focus?'is-focus ':'')+(gift?'gift ':'')}>
  {!focus&&<header className="app-header">
   <Logo/>
   {!gift&&<nav aria-label="Navigation">{tabs.map(({id,name,icon:Icon})=>
    <button key={id} aria-label={name} aria-current={tab===id?'page':undefined} onClick={()=>unsaved.current&&id!=='widgets'&&id!=='display'?leave(id):go(id)}><Icon/><span>{name}</span></button>
   )}</nav>}
   <div className="row tight">
    <IconButton label="Hilfe" onClick={help}><CircleHelp/></IconButton>
    <button className="avatar" aria-label="Konto" onClick={()=>setDialog('profile')}>{nameOf(account.me)[0]}</button>
   </div>
  </header>}
  {update&&(drawing||tab==='widgets'||tab==='display')&&<div className="offline" role="status">Neue Version bereit · {!drawing?'Offene Änderungen zuerst speichern.':unsafe?'Zeichnung zuerst senden oder das Bild sichern.':'Dein Entwurf bleibt gespeichert.'} {!(drawing&&unsafe)&&
   <button onClick={()=>sending()?say('Der Versand läuft noch.'):renew(update)} className="link">Neu laden</button>}</div>}
  {offline&&<div className="offline" role="alert">Keine Verbindung · Entwürfe bleiben lokal. <button onClick={()=>void refresh()} className="link">Erneut versuchen</button></div>}
  {drawing?<Editor key={[account.me,account.phase,version,edit?.id].join('_')} account={account} focus={focus} setFocus={setFocus} edit={edit} touched={touched} unsafe={setUnsafe} done={finish} cancel={()=>go('post')} help={help}/>:
   gift?<Welcome account={account} begin={()=>begin(true)}/>:
   tab==='display'||tab==='widgets'?<Display account={account} widgets={tab==='widgets'} editWidgets={()=>go('widgets')} offline={offline} unsaved={unsaved} done={finish}/>:
   <Collection key={account.me+tab} account={account} library={tab==='library'} done={finish} copy={openCopy} edit={entry=>{go('studio');setEdit(entry)}}/>}
  {notice&&<div className="toast" role="status">{notice}<IconButton label="Hinweis schliessen" onClick={()=>say('')}><X/></IconButton></div>}
  {dialog==='help'&&<Help account={account} close={close} skip={()=>setDialog('skip')}/>}
  {dialog==='profile'&&<Dialog title={nameOf(account.me)} close={close}>
   <div className="menu-list">
    <p className="muted">Deine Karten gehen an {nameOf(other(account.me))}.</p>
    <button onClick={help}><CircleHelp/>Hilfe</button>
    <button onClick={()=>void action('logout')}><LogOut/>Abmelden</button>
   </div>
  </Dialog>}
  {leaving&&<Dialog title="Änderungen verwerfen?" close={()=>leave(undefined)}>
   <div className="stack"><p>Deine Auswahl ist noch nicht gespeichert.</p>
   <button onClick={()=>leave(undefined)} className="primary">Weiter bearbeiten</button><button className="link" onClick={()=>{leave(undefined);go(leaving)}}>Verwerfen</button></div>
  </Dialog>}
  {dialog==='skip'&&<Dialog title="Einführung beenden?" close={close}>
   <div className="stack"><p>Ihr wechselt beide dauerhaft in den normalen Betrieb. Die Begrüssung auf dem Display von {nameOf(recipient)} wird entfernt. Es wird keine Karte verschickt.</p>
   <button onClick={close} className="primary">Zurück zur Einführung</button><button className="link" onClick={()=>void action('skip')}>Für beide beenden</button></div>
  </Dialog>}
 </div>
}
