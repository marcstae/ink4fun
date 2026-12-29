import {useEffect,useRef,useState,type PointerEvent,type RefObject} from 'react'
import {ArrowDown,ArrowUp,ArrowUpDown,GripVertical,ChevronLeft,BatteryLow,Battery,Mail,Images,Download,Thermometer,CalendarDays,CloudSun,Eye,Mountain,BusFront,Newspaper,RefreshCw,Save,Snowflake,CalendarHeart,PawPrint,Telescope,Map,MapPinned,Fuel,MountainSnow,Waves,CableCar,Repeat2,ChevronDown,ChevronRight,WifiOff,Moon,Plug,Radio,BookOpen,Pin,Clock3,Activity,Watch} from 'lucide-react'
import {sportFor,sportModes,swissTime,widgetTitles,widgetLimit,validFuel,required,incomplete,liveContact,type Account,type Settings,type Widget} from '../lib/model.ts'
import {call,readable,request,message} from '../lib/client.ts'
import {SportOptions,WidgetOptions,type Stories} from './WidgetOptions.tsx'
import {Dialog,IconButton} from './common.tsx'
import {Topic} from './Help.tsx'
import {RoomClimate,VentilationCoach} from './RoomClimate.tsx'

function SwissCross(){
 return <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M7 0h6v7h7v6h-7v7H7v-7H0V7h7Z"/></svg>
}
const icons={weather:CloudSun,agenda:CalendarDays,news:Newspaper,peak:Mountain,departures:BusFront,snow:Snowflake,
 countdown:CalendarHeart,animal:PawPrint,apod:Telescope,air:Map,trip:MapPinned,fuel:Fuel,votes:SwissCross,avalanche:MountainSnow,water:Waves,ski:CableCar,climate:Thermometer,garmin:Activity,coros:Watch}
const groups:Record<string,Widget[]>={
 Alltag:['agenda','weather','climate','departures','fuel','votes','news'],
 Entdecken:['animal','countdown','peak','trip','apod','air'],
 Draussen:['water','snow','avalanche','ski','garmin','coros']
}
const layouts={full:'Vollbild',both:'Mit Widgets'} as const
export function powerLabel(account:Account){
 const d=account.device
 const mode=d.power==='usb'?'USB':liveContact(d,account.time)?'Live':d.power==='live'?'Zuletzt live':d.power==='battery'?'Akku':d.power==='low'?'Bitte laden':'Unbekannt'
 return mode+(d.seen&&d.battery>=0?' · ca. '+d.battery+' %':'')
}
function DeviceStatus({account}:{account:Account}){
 const [info,open]=useState(false)
 const {device:d,time}=account
 const hour=Number(swissTime(time).slice(11,13))
 const low=d.power==='low',usb=d.power==='usb'
 const overdue=!!d.seen&&!low&&time>d.expected+30*60000
 const night=d.power==='battery'&&hour>=1&&hour<5
 const lastLive=d.power==='live'&&!liveContact(d,time)
 const age=Math.floor((time-d.seen)/60000)
 const contact=age<1?'Kontakt vor wenigen Sekunden':age<60?'Kontakt vor '+age+' Min.':'Zuletzt '+readable(d.seen)
 const [mode,Glyph]:[string,typeof Radio]=
  !d.seen?['Noch kein Kontakt',Radio]:
  low?['Akku fast leer',BatteryLow]:
  overdue?['Kein Kontakt',WifiOff]:
  usb?['Am Kabel',Plug]:
  night?['Ruhe bis 05:00',Moon]:
  lastLive?['Zuletzt live',Clock3]:
  d.power==='live'?['Live auf Akku',Radio]:
  [d.power==='battery'?'Auf Akku':'Verbunden',Radio]
 const hours=d.runtimeHours
 const remaining=hours!=null&&hours>0&&!low&&!overdue&&d.battery>=0?(hours>=48?Math.round(hours/24)+' Tage':hours+' Std.'):''
 const hint=!d.seen?'Display einschalten':low?'USB-C anschliessen':overdue||usb||lastLive||d.battery<0?contact:remaining?'Noch ca. '+remaining:'Laufzeit wird ermittelt'
 const rest=d.seen+d.wait*1000
 const meter=!!d.seen&&d.battery>=0&&<span className="battery-meter" aria-hidden="true"><span style={{width:d.battery+'%'}}/></span>
 const next=overdue?'Überfällig':low?'Pausiert':usb||liveContact(d,time)?'Alle 10 Sek.':
  d.expected>time?'Gegen '+swissTime(d.expected).slice(11)+' Uhr':'Wird erwartet'
 const detail=!d.seen?'Display einschalten und rechts kurz drücken.':
  low?'USB-C anschliessen und eine Taste drücken, um das Display zu wecken.':
  overdue?'Strom und WLAN prüfen, dann rechts kurz drücken.':
  d.battery<0?'Ladestand unbekannt':usb?remaining?'Auf Akku ca. '+remaining:'Am Kabel angeschlossen':
  remaining?'Noch ca. '+remaining+' bis zur Ladewarnung':'Laufzeit wird ermittelt'
 return <>
  <button className={'panel-status'+(low||overdue?' attention':'')} onClick={()=>open(true)} aria-haspopup="dialog" title="Displaystatus">
   <span className="power-copy"><strong><Glyph/>{mode}</strong><small>{hint}</small></span>
   {meter&&<span className="battery-value">{meter}{d.battery} %</span>}
   <ChevronRight/>
  </button>
  {rest>time&&<small className="panel-pause" role="status"><Clock3/>Schonpause bis {swissTime(rest).slice(11)} Uhr</small>}
  {info&&<Dialog title="Displaystatus" close={()=>open(false)}>
   <div className="status-details">
    <div className={'power-overview'+(low||overdue?' attention':'')}>
     {meter||<Glyph/>}
     <div className="power-copy"><h3>{!d.seen||overdue?mode:powerLabel(account)}</h3><small>{detail}</small></div>
    </div>
    {!!d.seen&&<dl>
     <div><dt>Letzter Kontakt</dt><dd>{readable(d.seen,overdue)}</dd></div>
     {overdue&&d.battery>=0&&<div><dt>Letzter Ladestand</dt><dd>Ca. {d.battery} %</dd></div>}
     <div><dt>Nächster Abruf</dt><dd>{next}</dd></div>
     {rest>time&&<div><dt>Schonpause</dt><dd>Bis {swissTime(rest).slice(11)} Uhr</dd></div>}
    </dl>}
    <div className="help-topics">
     <Topic icon={Battery} title="Akkulaufzeit">
      <dl>
       <div><dt>Ladewarnung</dt><dd>Bei ca. 10 %</dd></div>
       <div><dt>Erste Schätzung</dt><dd>Nach 24 Std. auf Akku und 3 Prozentpunkten Verbrauch</dd></div>
      </dl>
      <p>Der Ladestand ist aus der Spannung geschätzt. Für die Laufzeit zählen die letzten 28 Tage, neuere Werte stärker.</p>
     </Topic>
     <Topic icon={Mail} title="Neue Post">
      <dl>
       <div><dt>USB oder live</dt><dd>Alle 10 Sek.</dd></div>
       <div><dt>07–23 Uhr</dt><dd>Alle 30 Min.</dd></div>
       <div><dt>23–07 Uhr</dt><dd>Bis zu 2 Std.</dd></div>
       <div><dt>01–05 Uhr</dt><dd>Nachtruhe</dd></div>
      </dl>
      <p>Auf Akku startet die linke Taste eine Stunde Live-Empfang. Rechts holst du die Post sofort.</p>
     </Topic>
     <Topic icon={Images} title="Bildwechsel">
      <dl>
       <div><dt>Direkt nacheinander</dt><dd>Bis zu 3 Bilder</dd></div>
       <div><dt>Danach</dt><dd>1 Wechsel pro 3 Min. Pause</dd></div>
      </dl>
     </Topic>
     <Topic icon={Download} title="Updates über WLAN">
      <dl>
       <div><dt>Auf Akku</dt><dd>Ab 50 %</dd></div>
       <div><dt>Am Kabel</dt><dd>Ab 30 %</dd></div>
      </dl>
      <p>Das Display prüft etwa einmal täglich beim Postabruf auf Updates.</p>
     </Topic>
    </div>
    <small className="row between">Firmware <span>{d.firmware||'–'}</span></small>
   </div>
  </Dialog>}
 </>
}
const snowCredit=<a href="https://www.slf.ch/" target="_blank" rel="noreferrer">WSL-Institut für Schnee- und Lawinenforschung SLF</a>
function Credits({widgets}:{widgets:boolean}){
 return <details className="credits">
  <summary><BookOpen/>Datenquellen<ChevronDown/></summary>
  <div className="stack small">
   {!widgets&&<small>Temperatur und Luftfeuchte misst der Sensor im Rahmen. Daraus wird der Taupunkt berechnet.</small>}
   <small>{widgets?'Wetter':'Aussenluft für den Lüftcoach'} und Orte · <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> und <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a></small>
   {widgets&&<small>Schneehöhe · {snowCredit}. Messwerte gerundet, Änderung über 24 Stunden berechnet.</small>}
   <small>{widgets?'Wetter, Orte und Schnee':'Wetter und Orte'} · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></small>
   {widgets&&<>
   <small>Schlagzeilen · <a href="https://www.srf.ch/news/schweiz" target="_blank" rel="noreferrer">SRF</a></small>
   <small>Fahrplan · <a href="https://transport.opendata.ch/" target="_blank" rel="noreferrer">Opendata.ch und search.ch</a></small>
   <small>Gipfel und Karte · swissNAMES3D und swissBOUNDARIES3D 2026, © <a href="https://www.swisstopo.admin.ch/de/landschaftsmodell-swissnames3d" target="_blank" rel="noreferrer">swisstopo</a></small>
   <small>Bild des Tages · <a href="https://science.nasa.gov/apod/" target="_blank" rel="noreferrer">NASA APOD</a>. Bildnachweis beim Beitrag.</small>
   <small>Historische Luftbilder · SWISSIMAGE HIST 1946, © <a href="https://map.geo.admin.ch/" target="_blank" rel="noreferrer">swisstopo</a></small>
   <small>Bleifrei 95 · <a href="https://www.villoel.ch/preise/" target="_blank" rel="noreferrer">Villoel</a> und <a href="https://www.tcs.ch/de/camping-reisen/reiseinformationen/wissenswertes/fahrkosten-gebuehren/benzinpreise-schweiz.php" target="_blank" rel="noreferrer">TCS</a></small>
   <small>Abstimmungen · <a href="https://www.admin.ch/de/abstimmungstermine" target="_blank" rel="noreferrer">Bundesrat</a> und <a href="https://opendata.swiss/de/dataset/echtzeitdaten-am-abstimmungstag-zu-eidgenoessischen-abstimmungsvorlagen" target="_blank" rel="noreferrer">BFS</a></small>
   <small>Lawinen · {snowCredit} · <a href="https://pro.slf.ch/" target="_blank" rel="noreferrer">Rückmeldung ans SLF</a></small>
   <small>Skigebiete · <a href="https://snow.myswitzerland.com/schneebericht/" target="_blank" rel="noreferrer">Schweiz Tourismus</a></small>
   <small>Wasser · BAFU Hydrologie via <a href="https://api.existenz.ch/#hydro" target="_blank" rel="noreferrer">Existenz.ch</a></small>
   </>}
  </div>
 </details>
}
function WidgetOrder({items,change}:{items:Widget[];change:(order:Widget[])=>void}){
 const list=useRef<HTMLDivElement>(null)
 const [drag,setDrag]=useState<{pointer:number;from:number;to:number}>()
 useEffect(()=>{list.current?.scrollIntoView({block:'nearest'})},[])
 function moved(from:number,to:number){
  const result=[...items]
  result.splice(to,0,...result.splice(from,1))
  return result
 }
 function point(e:PointerEvent<HTMLDivElement>){
  if(drag?.pointer!==e.pointerId)return
  const index=Array.from(e.currentTarget.children).findIndex(row=>e.clientY<row.getBoundingClientRect().bottom)
  const to=index<0?items.length-1:index
  if(e.type==='pointerup'){
   if(drag.from!==to)change(moved(drag.from,to))
   setDrag(undefined)
  }else if(drag.to!==to)setDrag({...drag,to})
 }
 const visible=drag?moved(drag.from,drag.to):items
 return <>
  <p className="layout-hint">Was dir wichtig ist, kommt nach oben. Ziehe am Griff oder tippe auf die Pfeile.</p>
  <div ref={list} className="widget-list sorting" onPointerMove={point} onPointerUp={point}
   onPointerCancel={e=>{if(drag?.pointer===e.pointerId)setDrag(undefined)}}
   onLostPointerCapture={e=>{if(drag?.pointer===e.pointerId)setDrag(undefined)}}>
   {visible.map((key,i)=>{
    const title=widgetTitles[key]
    return <div className={'widget row tight'+(drag?.to===i?' moving':'')} key={key} id={'widget-'+key}>
     <span className="grip" aria-hidden="true" onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0||drag)return
      // Capture on the list so reordering its children keeps the touch on iOS.
      list.current!.setPointerCapture(e.pointerId)
      setDrag({pointer:e.pointerId,from:i,to:i})
     }}><GripVertical/></span>
     <span className="grow">{title}<small>{'Priorität '+(i+1)}</small></span>
     <IconButton disabled={!i||!!drag} label={title+' nach oben'} onClick={()=>change(moved(i,i-1))}><ArrowUp/></IconButton>
     <IconButton disabled={i===items.length-1||!!drag} label={title+' nach unten'} onClick={()=>change(moved(i,i+1))}><ArrowDown/></IconButton>
    </div>
   })}
  </div>
 </>
}

function PinSelection({s,save,close,apply}:{s:Settings;save:boolean;close:()=>void;apply:(pins:Widget[])=>void}){
 const [pins,pick]=useState(s.pinned)
 const full=pins.length===widgetLimit
 const notes:Partial<Record<Widget,string>>={agenda:'Auch an Tagen ohne Termine',ski:'Auch ohne Tagesbericht',countdown:'Bis zum Ereignis'}
 return <Dialog title="Immer anzeigen" close={close}>
  <div className="stack">
   <div>Angeheftete Widgets behalten ihren Platz. Fehlen aktuelle Daten, siehst du dort einen Hinweis.
    <small className="pin-count" role="status"><Pin/>{pins.length} von {widgetLimit} Plätzen reserviert</small>
   </div>
   <div className="pin-list">{s.order.filter(k=>s[k]).map(k=>{
    const Glyph=icons[k],checked=pins.includes(k)
    const note=checked?notes[k]:undefined
    return <label key={k} className="widget-label">
     <span className={'widget-icon '+k}><Glyph/></span>
     <span className="grow">{widgetTitles[k]}{note&&<small>{note}</small>}</span>
     <input type="checkbox" aria-label={widgetTitles[k]+' immer anzeigen'} checked={checked} disabled={full&&!checked}
      onChange={()=>pick(checked?pins.filter(p=>p!==k):[...pins,k])}/>
    </label>
   })}</div>
   <div className="pin-footer">
    {full&&<small>Für ein anderes Widget gib zuerst einen Platz frei.</small>}
    <div className="row buttons">
     <button onClick={close}>Zurück</button>
     <button className="primary" onClick={()=>apply(pins)}>{save?<><Save/>Speichern</>:'Übernehmen'}</button>
    </div>
   </div>
  </div>
 </Dialog>
}

function settingsKey(s:Settings){
 const order=s.order.filter(k=>s[k])
 return JSON.stringify({...s,layout:s.layout==='full'?'full':'both',order,pinned:order.filter(k=>s.pinned.includes(k))})
}

// Both tabs edit the same draft, including an unsaved calendar link and weather location.
export default function Display({account,widgets,editWidgets,offline,unsaved,done}:{
 account:Account;widgets:boolean;editWidgets:()=>void;offline:boolean;unsaved:RefObject<boolean>;done:(message:string)=>void
}){
 const [s,set]=useState<Settings>(account.settings)
 const [saved,markSaved]=useState(account.settings)
 const autoEnabled=useRef(false)
 const [link,setLink]=useState<string>()
 const provider=sportFor(account.me)
 const [sportSet,connected]=useState(account.sportSet)
 const [busy,lock]=useState(false)
 const [error,fail]=useState('')
 const [img,preview]=useState('')
 const [visible,setVisible]=useState<Widget[]>([])
 const [calendarIssue,setCalendarIssue]=useState<string|null>(null)
 const [pinStep,pin]=useState<'edit'|'save'|'done'>()
 const [opened,open]=useState<Widget|'coach'>()
 const [sort,sorting]=useState(false)
 const [editHidden,editSelection]=useState(false)
 const masked=account.device.widgetsHidden
 const paused=masked&&!editHidden
 const [group,filter]=useState('Alle')
 const [headlines,show]=useState<Stories>({})
 const isFull=paused||s.layout==='full'
 const active=s.order.filter(k=>s[k])
 const hidden=active.filter(k=>!visible.includes(k)&&!(k==='agenda'&&calendarIssue))
 const overflow=active.length>widgetLimit
 const pinned=active.filter(k=>s.pinned.includes(k))
 const shared=s.calendarSource==='shared'
 const dirty=(!shared&&link!==undefined)||settingsKey(s)!==settingsKey(saved)
 const {climateCoach,latitude,longitude,location,region}=s
 const canSave=dirty&&(!paused||link===undefined&&settingsKey(s)===settingsKey({...saved,climateCoach,latitude,longitude,location,region}))
 const items=(group==='Aktiv'?active:group==='Alle'?s.order:s.order.filter(k=>groups[group].includes(k)))
  .filter(k=>k!=='garmin'&&k!=='coros'||k===provider)
 const sport=sportSet?sportModes[s.sportMode]:'Konto verbinden'
 const summary={weather:s.location,agenda:shared?s.busy?'Unser Kalender · Anonym':'Unser Kalender':s.busy?'Anonyme Anzeige':'Mit Termintiteln',news:'Schweiz',departures:s.station||'Haltestelle wählen',peak:'Ab '+s.location,snow:s.snowStation||'Messstation wählen',
  countdown:s.event||'Ereignis wählen',animal:s.pet==='both'?'Im Wechsel':s.pet==='duck'?'Ente':'Otter',apod:'Astronomie',air:'swisstopo',trip:'Schweiz',
  votes:s.level==='ch'?'Schweiz':s.level==='town'?s.town||'Gemeinde wählen':s.canton,fuel:s.compare?'Mit Fahrtkosten':'Villnachern',
  avalanche:s.avalancheRegion||'Warnregion wählen',ski:s.resort||'Gebiet wählen',water:s.waterStation||'Messstelle wählen',
  climate:'Temperatur und Luftfeuchte',garmin:sport,coros:sport}
 const change=(patch:Partial<Settings>)=>{set({...s,...patch});preview('');fail('')}
 // Every answer counts. Removing and connecting again can happen between two polls.
 useEffect(()=>{connected(account.sportSet)},[account.settings])
 useEffect(()=>{if(sportSet&&opened===provider)fail('')},[sportSet])
 useEffect(()=>{
  unsaved.current=dirty
  return ()=>{unsaved.current=false}
 },[dirty,unsaved])
 // A second device can change the pins while this tab stays open.
 useEffect(()=>{
  if(dirty||busy||pinStep==='edit'||pinStep==='save'||settingsKey(account.settings)===settingsKey(saved))return
  set(account.settings);markSaved(account.settings);preview('');fail('');pin(undefined)
  autoEnabled.current=false
 },[account.settings])
 useEffect(()=>{
  editSelection(false);sorting(false);preview('');fail('');pin(undefined)
 },[masked])
 useEffect(()=>{
  if(!widgets)sorting(false)
  open(key=>widgets===(key==='coach')?undefined:key)
  window.scrollTo(0,0)
 },[widgets])
 useEffect(()=>{
  if(opened)document.getElementById('widget-'+opened)?.scrollIntoView({block:'nearest'})
 },[opened])
 useEffect(()=>()=>{if(img)URL.revokeObjectURL(img)},[img])
 useEffect(()=>{
  let active=true
  if(opened&&['news','peak','votes','trip','air','apod'].includes(opened)){
   call<Stories>('headlines?widget='+opened).then(v=>{if(active)show(v)}).catch(()=>{})
  }
  return ()=>{active=false}
 },[opened,account.settings.layout,account.settings.townId,account.settings.canton,account.settings.level])
 function toggle(key:Widget,checked:boolean){
  const pins=pinned.filter(k=>k!==key)
  if(checked&&(saved.pinned.includes(key)||key==='agenda'&&!saved.agenda)&&pins.length<widgetLimit)pins.push(key)
  let smart=s.smart
  if(checked&&active.length===widgetLimit&&!smart)smart=autoEnabled.current=true
  if(!checked&&active.length===widgetLimit+1&&autoEnabled.current)smart=autoEnabled.current=false
  pin(undefined)
  change({[key]:checked,pinned:pins,smart})
  open(checked&&key!=='news'&&key!=='peak'&&key!=='climate'?key:undefined)
 }
 async function connectSport(key:string){
  lock(true);fail('');preview('')
  try{
   const {sportSet}=await call<{sportSet:boolean}>('sport',{key})
   connected(sportSet)
   if(!sportSet)toggle(provider,false)
  }catch(e){fail(message(e))}finally{lock(false)}
 }
 function missing(key:Widget,text:string){
  if(!widgets)editWidgets()
  sorting(false);filter('Alle');open(key);fail(text)
  requestAnimationFrame(()=>document.getElementById('widget-'+key)?.scrollIntoView({block:'center'}))
 }
 async function save(sample:boolean,selection?:Widget[]){
  if(busy||!sample&&!canSave)return
  const calendar=shared?undefined:link?.trim()
  const key=isFull?undefined:incomplete(s)
  if(key)return missing(key,required[key]![1])
  if(!isFull&&s[provider]&&!sportSet)return missing(provider,'Bitte '+widgetTitles[provider]+' verbinden oder das Widget ausschalten.')
  if(s.agenda&&!isFull){
   if(shared&&!account.sharedCalendarSet)return missing('agenda','Der gemeinsame Kalender ist nicht eingerichtet.')
   if(!shared&&!calendar&&(!account.calendarSet||calendar===''))return missing('agenda','Bitte den Kalenderlink eintragen oder das Widget ausschalten.')
  }
  if(!sample&&!selection&&!isFull&&overflow&&pinStep!=='done'&&s.order.some(k=>s[k]!==saved[k])){
   preview('');pin('save');return
  }
  lock(true);fail('')
  try{
   const {consumption,fillLitres,detourKm}=account.settings
   const settings={...s,pinned:selection??pinned,...(validFuel(s)?{}:{consumption,fillLitres,detourKm})}
   const payload=paused&&sample?{settings:{...settings,layout:'full'}}:{settings,calendar}
   if(sample){
    const response=await request('display-preview',payload)
    const keys=response.headers.get('X-Widgets')?.split(',').map(key=>key.trim())||[]
    setCalendarIssue(response.headers.get('X-Calendar'))
    setVisible(active.filter(k=>keys.includes(k)))
    preview(URL.createObjectURL(await response.blob()))
   }else{
    await call('settings',{...payload,previousPins:saved.pinned})
    set(settings);markSaved(settings);autoEnabled.current=false
    setLink(undefined);preview('');open(undefined);sorting(false)
    editSelection(false)
    done(paused?'Einstellungen gespeichert.':masked?'Gespeichert. Die mittlere Taste blendet deine Widgets wieder ein.':'Dein Display übernimmt die Einstellungen beim nächsten Abruf.')
   }
  }catch(e){fail(message(e))}finally{lock(false)}
 }
 const previewButton=<button className="subtle" disabled={busy} onClick={()=>void save(true)}>{busy?<RefreshCw className="spin"/>:<Eye/>}Vorschau</button>
 return <main className="content device-page">
  <div className="page-title">
   <h1>{widgets?sort?'Reihenfolge':'Widgets':'Mein Display'}</h1>
   {widgets&&!isFull&&active.length>1&&<button disabled={busy} className="sort subtle" onClick={()=>{sorting(!sort);open(undefined)}}>{sort?<><ChevronLeft/>Alle Widgets</>:<><ArrowUpDown/>Sortieren</>}</button>}
   {!widgets&&!dirty&&previewButton}
  </div>
  <div className="display-page">
   {!widgets?<div className="stack">
    <div className="display-overview">
     <DeviceStatus account={account}/>
     <RoomClimate account={account} offline={offline}/>
    </div>
    <VentilationCoach account={account} offline={offline} s={s} change={change} busy={busy} expanded={opened==='coach'} toggle={()=>open(opened==='coach'?undefined:'coach')}/>
   </div>:
   <fieldset disabled={busy} className="display-options" aria-label="Anzeige und Widgets">
    {sort?<WidgetOrder items={active} change={keys=>change({order:[...keys,...s.order.filter(k=>!s[k])]})}/>:<>
    <div className="layouts" role="group" aria-label="Anzeige">{(Object.keys(layouts) as (keyof typeof layouts)[]).map(k=><button key={k} aria-pressed={isFull===(k==='full')}
     disabled={paused} onClick={()=>{change({layout:k});open(undefined)}}>
     <span aria-hidden="true" className={'layout-sample '+k}><span/></span>{layouts[k]}
    </button>)}</div>
    {masked?<small className="layout-hint" role="status">Am Display ausgeblendet. Die mittlere Taste zeigt deine Widgets wieder an.
     {paused&&<button className="link" onClick={()=>editSelection(true)}>Auswahl bearbeiten</button>}</small>:
     (isFull||!active.length)&&<small className="layout-hint">{isFull?
      active.length?'Deine Widgets sind ausgeblendet. Die Auswahl bleibt gespeichert.':'Zeige Wetter oder Raumklima neben der Karte.':
      'Wähle, was neben deiner Karte erscheint.'}</small>}
    {!isFull&&<>
    <div className="chips widget-groups" role="group" aria-label="Widgets filtern">
     {['Alle','Aktiv',...Object.keys(groups)].map(name=><button key={name} aria-pressed={group===name} onClick={()=>{filter(name);open(undefined)}}>{name}{name==='Aktiv'?' '+active.length:''}</button>)}
    </div>
    {!items.length&&<p className="layout-hint">Du hast noch keine Widgets eingeschaltet.</p>}
    {!!items.length&&<div className="widget-list">{items.map(key=>{
     const Glyph=icons[key],title=widgetTitles[key],expanded=opened===key
     const text=<><span className={'widget-icon '+key}><Glyph/></span><span className="grow">{title}{s[key]&&<small>{summary[key]}{pinned.includes(key)&&<Pin aria-label="Immer anzeigen"/>}</small>}</span></>
     return <div className="widget" id={'widget-'+key} key={key}>
      <div className="row tight">
       {s[key]&&key!=='climate'?<button className="widget-label grow" aria-label={title+' einstellen'} aria-expanded={expanded} onClick={()=>open(expanded?undefined:key)}>
        {text}<ChevronDown/>
       </button>:<label className="widget-label grow" htmlFor={'toggle-'+key}>{text}</label>}
        <label className="widget-switch"><input id={'toggle-'+key} type="checkbox" aria-label={title} checked={s[key]} onChange={e=>toggle(key,e.target.checked)}/></label>
      </div>
      {expanded&&s[key]&&(key===provider?
       <SportOptions provider={provider} mode={s.sportMode} choose={sportMode=>change({sportMode})} linked={sportSet} connect={connectSport}/>:
       <WidgetOptions kind={key} s={s} change={change} now={account.time} stories={headlines}
        calendarSet={account.calendarSet} sharedCalendarSet={account.sharedCalendarSet} link={link} setLink={v=>{setLink(v);fail('')}}/>)}
     </div>
    })}</div>}
    </>}
    </>}
    {!isFull&&!sort&&active.length>0&&<div className="auto-choice">
     <button className="pin-summary" onClick={()=>pin('edit')} aria-haspopup="dialog">
      <Pin/><span className="grow">Immer anzeigen<small>{pinned.map(k=>widgetTitles[k]).join(' · ')||'Keine Plätze reserviert'}</small></span><ChevronRight/>
     </button>
     <div className="row between tight">
      <label htmlFor="automatic" className="auto-label"><Repeat2/>Automatische Auswahl</label>
      <label className="widget-switch"><input id="automatic" type="checkbox" aria-label="Automatische Auswahl" aria-describedby="auto-help"
       checked={s.smart} onChange={e=>{autoEnabled.current=false;change({smart:e.target.checked})}}/></label>
     </div>
     <small id="auto-help" aria-live="polite">{overflow?
      pinned.length===widgetLimit?'Alle Plätze sind reserviert. Unter «Immer anzeigen» kannst du einen freigeben.':
      s.smart?'Es gibt '+widgetLimit+' Plätze für '+active.length+' Widgets. Die Automatik verteilt die freien Plätze.':'Die freien Plätze folgen deiner Reihenfolge.':
      'Alle haben Platz. Ab fünf Widgets wählt die Automatik aus.'}</small>
     {s.smart&&overflow&&pinned.length<widgetLimit&&<details>
      <summary>Was hat bei Platzmangel Vorrang?</summary>
      <ul>
       <li>ÖV von Montag bis Freitag zwischen 6 und 9 Uhr</li>
       <li>Schnee, Skigebiet und Lawinen von November bis April</li>
       <li>Wassertemperatur von Mai bis September</li>
       <li>Countdown ab 30 Tagen vor dem Ereignis</li>
      </ul>
      <small>Sonst gilt deine Reihenfolge. Gibt es mehr passende Widgets als Plätze, wechselt das letzte täglich.</small>
     </details>}
    </div>}
   </fieldset>}
   <Credits key={widgets?'widgets':'display'} widgets={widgets}/>
   {widgets||dirty?<div className="display-actions">
    {widgets&&!isFull&&!sort&&overflow&&<button className="auto-jump" onClick={()=>{
     const toggle=document.getElementById('automatic')
     toggle?.focus()
     toggle?.scrollIntoView({block:'center'})
    }}>
     <span role="status">{pinned.length===widgetLimit?'Alle Plätze reserviert':s.smart?'Bis zu '+widgetLimit+' von '+active.length+' im Wechsel':'Bis zu '+widgetLimit+' von '+active.length+' nach Priorität'}</span><ChevronDown/>
    </button>}
    {error&&!img&&<p role="alert" className="error">{error}</p>}
    <div className="row buttons">
     {previewButton}
     <button className="primary" disabled={busy||!canSave} onClick={()=>void save(false)}><Save/>Speichern</button>
    </div>
   </div>:error&&!img&&<p role="alert" className="error">{error}</p>}
  </div>
  {(pinStep==='edit'||pinStep==='save')&&<PinSelection s={{...s,pinned}} save={pinStep==='save'} close={()=>pin(undefined)} apply={pins=>{
   pin('done');change({pinned:pins})
   if(pinStep==='save')void save(false,pins)
  }}/>}
  {img&&<Dialog title="Vorschau" wide close={()=>preview('')}>
   <div className="stack">
    <img className="card-image" src={img} alt="Dein Display mit den gewählten Widgets"/>
    {!isFull&&active.length>0&&<div className="selection-preview">
     <strong>{visible.length?'Jetzt sichtbar · '+visible.length+' von '+active.length:'Gerade ist die ganze Karte sichtbar'}</strong>
     {!!visible.length&&<p>{visible.map(k=>widgetTitles[k]).join(' · ')}</p>}
     {!!hidden.length&&<small>Zurzeit ausgeblendet · {hidden.map(k=>widgetTitles[k]).join(' · ')}</small>}
     {calendarIssue&&<div className="calendar-hint" role="status">
      <strong><CalendarDays aria-hidden="true"/>Kalender</strong>
      <small>{calendarIssue==='empty'?'Noch keine kommenden Termine im geteilten Kalender. Neue Einträge können etwas später erscheinen.':
       calendarIssue==='capacity'?'Alle Plätze sind belegt. Reserviere unter «Immer anzeigen» einen Platz für den Kalender.':
       shared?'Unser Kalender konnte gerade nicht geladen werden. Beim nächsten Abruf versuchen wir es wieder.':
       'Der Kalender konnte gerade nicht geladen werden. Prüfe bei Bedarf den Freigabelink.'}</small>
      {calendarIssue!=='capacity'&&<button className="link" disabled={busy} onClick={()=>void save(true)}><RefreshCw className={busy?'spin':''}/>Erneut prüfen</button>}
     </div>}
    </div>}
    {visible.includes('snow')&&<small>Schneehöhe vom {snowCredit}</small>}
    {error&&<p role="alert" className="error">{error}</p>}
    <div className="row buttons">
     <button onClick={()=>preview('')}>Zurück</button>
     {(!paused||canSave)&&<button className="primary" disabled={busy||!canSave} onClick={()=>void save(false)}><Save/>Speichern</button>}
    </div>
   </div>
  </Dialog>}
 </main>
}
