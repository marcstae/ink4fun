import {useEffect,useState} from 'react'
import {CalendarDays,EyeOff,ChevronDown,Check,RefreshCw,Search,MapPin,BusFront,Snowflake,Cake,Heart,TreePine,Plane,Star} from 'lucide-react'
import {call} from '../lib/client.ts'
import {cantons,sportModes,symbols,swissTime,type Widget,type Settings,type Place,type Station,type SnowStation,type Area,type Municipality,type Resort,type WaterStation} from '../lib/model.ts'
import {dayIndex} from '../lib/visibility.ts'
import type {VoteInfo} from '../server/votes.ts'
import {IconButton} from './common.tsx'

type Update=(s:Partial<Settings>)=>void
export type Stories=Partial<Record<'apod'|'air'|'news'|'peak',{title:string;link:string}>>&{votes?:VoteInfo;trip?:{title:string;link:string;detail:string;canton:string}}
const searches={
 weather:['places','Ort oder PLZ','Ort'],
 departures:['stations','Haltestelle','Haltestelle'],
 snow:['snow-stations','SLF-Messstation oder Ort','Messstation'],
 ski:['resorts','Skigebiet','Skigebiet'],avalanche:['regions','Warnregion','Warnregion'],
 water:['waters','Fluss, See oder Ort','Messstelle'],votes:['municipalities','Gemeinde','Gemeinde']
}
type Choice=Place|Station|Area|WaterStation|Resort|Municipality|(SnowStation&{km?:number})
function choiceName(p:Choice){
 if('station' in p)return p.station
 if('snowStation' in p)return p.snowStation
 if('resort' in p)return p.resort
 if('avalancheRegion' in p)return p.avalancheRegion
 if('waterStation' in p)return p.waterStation
 if('town' in p)return p.town+' · '+p.canton
 return placeName(p)
}
const placeName=(p:Place)=>[p.location,p.region].filter(Boolean).join(' · ')
export function Lookup({settings,kind,choose}:{settings:Settings;kind:keyof typeof searches;choose:(choice:Choice)=>void}){
 const [endpoint,label,subject]=searches[kind]
 const current={weather:placeName(settings),departures:settings.station,snow:settings.snowStation,water:settings.waterStation,
  votes:settings.town?settings.town+' · '+settings.canton:'',avalanche:settings.avalancheRegion,ski:settings.resort}[kind]
 const initial=kind==='weather'?settings.location:kind==='snow'?settings.snowId:kind==='votes'?settings.town:current
 const [query,set]=useState<string>()
 const [error,fail]=useState('')
 const [results,list]=useState<Choice[]>([])
 const [busy,lock]=useState(false)
 const name=(query??initial).trim()
 async function search(){
  try{
   lock(true);fail('');list([])
   const matches=await call<Choice[]>(endpoint,{name})
   list(matches)
   if(!matches.length)fail('Keine Treffer. Versuche einen anderen Namen.')
  }catch{fail('Suche nicht erreichbar. Bitte nochmals versuchen.')}finally{lock(false)}
 }
 return <div className="stack small">
  <form className="row" onSubmit={e=>{e.preventDefault();if(name.length>=2&&!busy)void search()}}>
   <input type="search" aria-label={label} placeholder={label} value={query??current} onFocus={e=>e.currentTarget.select()}
    onChange={e=>{set(e.target.value);list([]);fail('')}} readOnly={busy} maxLength={60}/>
   <IconButton type="submit" label={subject+' suchen'} disabled={name.length<2||busy}>{busy?<RefreshCw className="spin"/>:<Search/>}</IconButton>
  </form>
  {error&&<small role="alert" className="error">{error}</small>}
  {results.map(p=><button className="place" key={JSON.stringify(p)}
   onClick={()=>{choose('snowId' in p?{snowId:p.snowId,snowStation:p.snowStation}:p);list([]);set(undefined)}}>
   {'snowId' in p?<><Snowflake/>{p.snowStation}{p.km!==undefined&&<small>ca. {p.km} km</small>}</>:'station' in p?<><BusFront/>{p.station}</>:<><MapPin/>{choiceName(p)}</>}
  </button>)}
  {current&&<span className="chosen" role="status"><Check/>{query!==undefined?'Ausgewählt · '+current:subject+' ausgewählt'}</span>}
 </div>
}

const installed=typeof window!=='undefined'&&matchMedia('(display-mode: standalone)').matches
const glyphs={heart:Heart,tree:TreePine,cake:Cake,plane:Plane,star:Star,calendar:CalendarDays}
export function SportOptions({provider,mode,choose,linked,connect}:{
 provider:'garmin'|'coros';mode:Settings['sportMode'];choose:(value:Settings['sportMode'])=>void;linked:boolean;connect:(key:string)=>void
}){
 const [key,setKey]=useState('')
 // Garmin shows a key only once. Keep it until the connection works.
 useEffect(()=>{if(linked)setKey('')},[linked])
 return <div className="widget-detail stack small">
  <label className="category-field">Anzeige<select value={mode} onChange={e=>choose(e.target.value as Settings['sportMode'])}>
   {Object.entries(sportModes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
  </select><ChevronDown aria-hidden="true"/></label>
  <small>{mode==='auto'?'Eine Aktivität von heute hat Vorrang. Sonst siehst du die Tageswerte oder die letzte Aktivität.':
   mode==='both'?'Aktivität und Tageswerte teilen sich einen Platz. Fehlt ein Teil, bekommt der andere mehr Raum.':
   mode==='daily'?'Schritte, Schlaf und Ruhepuls von heute, soweit verfügbar.':'Sportart, Datum, Strecke und Dauer der letzten Aktivität, soweit verfügbar.'}</small>
  {linked?<div className="row between">
   <span className="chosen" role="status"><Check/>Verbunden</span>
   <button className="link" onClick={()=>connect('')}>Zugang jetzt entfernen</button>
  </div>:provider==='garmin'?<>
   <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noreferrer">Persönlichen Schlüssel bei Garmin erstellen</a>
   <label>Garmin-API-Schlüssel<input type="password" autoComplete="off" spellCheck="false" maxLength={2048} value={key}
    onChange={e=>setKey(e.target.value.trim())} placeholder="Schlüssel einfügen"/></label>
   <button disabled={!key} onClick={()=>connect(key)}>Garmin verbinden</button>
  </>:<>
   {/* On iPhone a new window can leave the installed app and its session. */}
   <a href="/api/coros-connect" target={installed?undefined:'_blank'} rel="noopener">COROS verbinden</a>
   <small>Erteile die Freigabe für dein europäisches COROS-Konto{installed?'. Speichere andere Änderungen vorher und schalte COROS danach hier ein':' im neuen Tab und kehre hierher zurück'}. ink4fun fragt nur Aktivitäten und Tageswerte ab und ändert keine Einträge.</small>
  </>}
  {!linked&&<small>Dein Zugang wird beim Verbinden verschlüsselt gespeichert. Deine Werte erscheinen auf deinem Rahmen.</small>}
 </div>
}
function Countdown({s,change,now}:{s:Settings;change:Update;now:number}){
 const days=dayIndex(s.eventDate)-dayIndex(swissTime(now).slice(0,10))
 return <>
  <label>Ereignis<input maxLength={48} value={s.event} placeholder="Zum Beispiel Ferien" onChange={e=>change({event:e.target.value})}/></label>
  <label>Datum<input type="date" value={s.eventDate} max="2099-12-31" onChange={e=>change({eventDate:e.target.value})}/></label>
  <div className="event-symbols" role="group" aria-label="Symbol">{(Object.keys(symbols) as Settings['symbol'][]).map(symbol=>{
   const Icon=glyphs[symbol]
   return <button key={symbol} title={symbols[symbol]} aria-label={symbols[symbol]} aria-pressed={s.symbol===symbol} onClick={()=>change({symbol})}><Icon/></button>
  })}</div>
  {s.eventDate&&<small>{days<0?'Das Datum ist vorbei. Der Countdown ist ausgeblendet.':days===0?'Heute ist es so weit.':days===1?'Noch ein Tag.':'Noch '+days+' Tage.'}</small>}
 </>
}

function Amount({label,value,update}:{label:string;value:number;update:(value:number)=>void}){
 const [edit,set]=useState<string>()
 return <label>{label}<input type="text" inputMode="decimal" maxLength={8} value={edit??(Number.isFinite(value)?value:'')}
  onFocus={e=>e.target.select()} onBlur={()=>set(undefined)} onChange={e=>{
   const text=e.target.value.trim()
   set(text);update(/^\d+(?:[.,]\d*)?$/.test(text)?Number(text.replace(',','.')):NaN)
  }}/></label>
}
function Fuel({s,change}:{s:Settings;change:Update}){
 return <>
  <label className="check"><input type="checkbox" checked={s.compare} onChange={e=>change({compare:e.target.checked})}/>Lohnt sich die Fahrt?</label>
  {s.compare&&<>
   <Amount label="Zusatzstrecke hin und zurück (km)" value={s.detourKm} update={detourKm=>change({detourKm})}/>
   <div className="fuel-pair">
    <Amount label="Verbrauch (l/100 km)" value={s.consumption} update={consumption=>change({consumption})}/>
    <Amount label="Tankmenge (l)" value={s.fillLitres} update={fillLitres=>change({fillLitres})}/>
   </div>
   <small>Vergleich mit dem Schweizer TCS-Durchschnitt für Bleifrei 95, abzüglich Benzin für die Zusatzstrecke. Ohne aktuellen Vergleich bleibt der Preis sichtbar.</small>
  </>}
 </>
}
function Votes({s,change,data}:{s:Settings;change:Update;data?:VoteInfo}){
 return <>
  <label className="category-field">Ergebnisse für<select value={s.level} onChange={e=>change({level:e.target.value as Settings['level']})}>
   <option value="ch">Schweiz</option><option value="canton">Kanton</option><option value="town">Gemeinde</option>
  </select><ChevronDown aria-hidden="true"/></label>
  {s.level==='canton'&&<label className="category-field">Kanton<select value={s.canton} onChange={e=>change({canton:e.target.value,town:'',townId:''})}>{cantons.map(c=><option key={c}>{c}</option>)}</select><ChevronDown aria-hidden="true"/></label>}
  {s.level==='town'&&<Lookup settings={s} kind="votes" choose={change}/>}
  <small>{s.level==='ch'?'Nächster bestätigter Urnengang oder jüngste Bundesresultate.':'Lokaler Ja-Anteil bei kantonalen Vorlagen oder beim Bund. Eigene Gemeindevorlagen sind nicht enthalten.'} Bei mehreren Resultaten wechselt die Vorlage täglich.</small>
  {data&&<details><summary>Letzter Abruf · {data.scope}</summary>
   {data.next&&<p>{data.next.date.split('-').reverse().join('.')} · {data.next.title}</p>}
   {data.items.map(v=><p key={v.title}>{data.date.split('-').reverse().join('.')} · {v.title} · {v.yes==null?'Offen':v.yes.toFixed(1)+' % Ja'}{v.provisional?' (vorläufig)':''}</p>)}
  </details>}
 </>
}

export function WidgetOptions({kind,s,change,now,stories,calendarSet,sharedCalendarSet,link,setLink}:{kind:Widget;s:Settings;change:Update;now:number;stories:Stories;calendarSet:boolean;sharedCalendarSet:boolean;link?:string;setLink:(value?:string)=>void}){
 const story=kind==='trip'||kind==='air'||kind==='apod'||kind==='peak'||kind==='news'?stories[kind]:undefined
 return <div className="widget-detail stack small">
  {kind in searches&&kind!=='votes'&&<Lookup settings={s} kind={kind as keyof typeof searches} choose={change}/>}
  {kind==='countdown'&&<Countdown s={s} change={change} now={now}/>}
  {kind==='fuel'&&<Fuel s={s} change={change}/>}
  {kind==='votes'&&<Votes s={s} change={change} data={stories.votes}/>}
  {kind==='departures'&&<small>Der Stand gilt zur angegebenen Uhrzeit. Auf Akku können Abfahrten älter sein.</small>}
  {kind==='snow'&&<small>Schneehöhe und Änderung in 24 Stunden. Auch Setzung und Schmelze zählen.</small>}
  {kind==='news'&&<small>Aktuelle Schlagzeile aus der Schweiz.</small>}
  {kind==='peak'&&<small>Jeden Tag ein Gipfel mit Höhe und Luftlinie zum Wetterort.</small>}
  {kind==='ski'&&<small>Geöffnete Anlagen und Pistenkilometer laut heutigem Bericht. <a href={s.skiId?'https://snow.myswitzerland.com/schneebericht/'+s.skiId+'/':'https://snow.myswitzerland.com/schneebericht/'} target="_blank" rel="noreferrer">Schneebericht</a></small>}
  {kind==='water'&&<small>Temperatur im Fluss oder See an der Messstelle. Messwerte können von der Badestelle abweichen.</small>}
  {kind==='avalanche'&&<small>Die Stufe ist ein Auszug und kann auf dem Display veraltet sein. Vor jeder Tour das <a href="https://www.slf.ch/de/lawinenbulletin-und-schneesituation/" target="_blank" rel="noreferrer">ganze SLF-Bulletin</a> prüfen.</small>}
  {kind==='animal'&&<label className="category-field">Illustration<select value={s.pet} onChange={e=>change({pet:e.target.value as Settings['pet']})}>
    <option value="both">Otter und Ente im Wechsel</option><option value="otter">Otter des Tages</option><option value="duck">Ente des Tages</option>
  </select><ChevronDown aria-hidden="true"/></label>}
  {['animal','peak'].includes(kind)&&<><small>Wetterort für dieses Display</small><Lookup settings={s} kind="weather" choose={change}/></>}
  {kind==='air'&&<small>Ein anderer Schweizer Ort aus dem Luftbildmosaik von 1946. © swisstopo</small>}
  {kind==='trip'&&<>
   {stories.trip&&<div><strong>{stories.trip.title} · {stories.trip.canton}</strong><p>{stories.trip.detail}</p></div>}
   <small>Jeden Tag eine neue Idee für zwei in der Schweiz. Vor der Fahrt Öffnungszeiten, Wetter und freie Plätze prüfen.</small>
  </>}
  {kind==='apod'&&<small>Das NASA-Bild mit Originaltitel. Videos, sehr helle Grafiken und extreme Bildformate bleiben im verlinkten Beitrag.</small>}
  {story&&<a target="_blank" rel="noopener noreferrer" href={story.link}>{kind==='trip'?'In Google Maps öffnen':story.title+(['peak','air'].includes(kind)?' auf der Karte':'')}</a>}
  {kind==='agenda'&&<>
   {(sharedCalendarSet||s.calendarSource==='shared')&&<div className="layouts calendar-source" role="group" aria-label="Kalenderquelle">
    <button aria-pressed={s.calendarSource==='shared'} disabled={!sharedCalendarSet} onClick={()=>change({calendarSource:'shared'})}>
     <span aria-hidden="true">💌</span>Unser Kalender
    </button>
    <button aria-pressed={s.calendarSource==='personal'} onClick={()=>change({calendarSource:'personal'})}>Eigener Link</button>
   </div>}
   {s.calendarSource==='shared'&&!sharedCalendarSet&&<small>Unser Kalender ist nicht mehr eingerichtet. Du kannst einen eigenen Link wählen.</small>}
   <label className="check"><input type="checkbox" checked={s.busy} onChange={e=>change({busy:e.target.checked})}/>Anonyme Anzeige</label>
   <div className={'calendar-example'+(s.busy?' anonymous':'')} role="status" aria-live="polite" aria-atomic="true">
    <small>Beispiel auf dem Display</small>
    <div><CalendarDays aria-hidden="true"/><strong>Morgen</strong><time>18:30</time></div>
    <b>{s.busy&&<EyeOff aria-hidden="true"/>}{s.busy?'Belegt':'Volleyball'}</b>
   </div>
   <small>{s.busy?'Datum und Uhrzeit bleiben sichtbar. Alle Titel werden durch «Belegt» ersetzt.':'Titel sind sichtbar. Private Termine heissen immer «Belegt».'}</small>
   {s.calendarSource==='personal'&&<>
    <label>Kalenderlink<input type="password" autoComplete="off" spellCheck="false" value={link||''} onChange={e=>setLink(e.target.value.trim()||undefined)} placeholder={calendarSet&&link===undefined?'Link gespeichert':'iCloud oder Google Kalender'}/></label>
    <details><summary>Wo finde ich den Link?</summary>
     <p><strong>iCloud auf dem iPhone</strong><br/>Kalender → Kalender → ⓘ neben dem gemeinsamen Kalender. Die Eigentümerin schaltet «Öffentlicher Kalender» ein und wählt «Link teilen» → «Kopieren».</p>
     <p><strong>Google Kalender am Computer</strong><br/>Einstellungen → gewünschten Kalender wählen → Kalender integrieren → «Privatadresse im iCal-Format» kopieren. Bei öffentlichen Kalendern geht auch die öffentliche iCal-Adresse.</p>
     <p>Den Link oben einfügen und speichern. Wer ihn kennt, kann alle freigegebenen Termine lesen. Die anonyme Anzeige gilt nur für das Display.</p>
     <a href="https://support.apple.com/de-ch/guide/iphone/iph7613c4fb/27/ios/27" target="_blank" rel="noreferrer">Anleitung von Apple</a>
     <a href="https://support.google.com/calendar/answer/37648?hl=de" target="_blank" rel="noreferrer">Anleitung von Google</a>
    </details>
    {calendarSet&&<button className="link" onClick={()=>{setLink('');change({agenda:false})}}>Link beim Speichern entfernen</button>}
   </>}
  </>}
 </div>
}
