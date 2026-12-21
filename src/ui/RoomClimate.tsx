import {ChevronDown,Clock3,CloudRain,Eye,EyeOff,Monitor,Wind} from 'lucide-react'
import {readable} from '../lib/client.ts'
import {swissTime,type Account,type Settings} from '../lib/model.ts'
import {Lookup} from './WidgetOptions.tsx'

const degrees=(n:number)=>Math.abs(n)<.05?'0.0':n.toFixed(1)

export function RoomClimate({account,offline}:{account:Account;offline:boolean}){
 const room=account.climate,stale=room?.stale||offline
 return <section className="room-climate" aria-labelledby="room-heading">
  <div className="row between">
   <h3 id="room-heading">Raumklima</h3>
   <small>{!room?'Noch keine Messung':stale?(offline?'Offline':'Veraltet')+' · '+readable(room.at):'Gemessen um '+swissTime(room.at).slice(11)}</small>
  </div>
  <dl className={'readings'+(stale?' old':'')}>
   <div><dt>Temperatur</dt><dd>{room?degrees(room.temperature):'–'} <span>°C</span></dd></div>
   <div><dt>Luftfeuchte</dt><dd>{room?room.humidity:'–'} <span>%</span></dd></div>
   <div><dt>Taupunkt</dt><dd>{room?.dewPoint==null?'–':degrees(room.dewPoint)} <span>°C</span></dd></div>
  </dl>
 </section>
}

export function VentilationCoach({account,s,change,offline,busy,expanded,toggle}:{
 account:Account;s:Settings;change:(patch:Partial<Settings>)=>void;offline:boolean;busy:boolean;expanded:boolean;toggle:()=>void
}){
 const {climate:room,settings:stored,device,time}=account
 const age=time-device.seen
 const showing=!offline&&device.ack==='air'&&device.seen>0&&age>=0&&age<=16*60000
 const moved=s.latitude!==stored.latitude||s.longitude!==stored.longitude||s.location!==stored.location
 const waiting=!s.climateCoach?'Aus':offline?'Keine Verbindung':!s.location?'Wetterort wählen':
  moved||!stored.climateCoach?'Aktiv nach dem Speichern':!room?'Wartet auf den Sensor':room.stale?'Wartet auf neue Messung':''
 const advice=waiting?null:room?.advice
 const outside=advice?.outdoor
 const tip=waiting||advice?.text||'Wartet auf Wetterdaten'
 return <section id="widget-coach" aria-label="Lüftcoach">
   <div className="row tight">
    <button className="widget-label grow" aria-label="Lüftcoach einstellen" aria-describedby="advice" aria-expanded={expanded} disabled={busy} onClick={toggle}>
     <span className={'widget-icon'+(advice?.urgent?' urgent':'')}>{advice?.rain?<CloudRain/>:<Wind/>}</span>
     <span className="grow">Lüftcoach<small id="advice" role="status" className={advice?.urgent?'urgent':advice&&advice.kind!=='none'?'airing':''}>{tip}</small></span>
     <ChevronDown/>
    </button>
    <label className="widget-switch"><input type="checkbox" aria-label="Lüftcoach" disabled={busy} checked={s.climateCoach}
     onChange={e=>change({climateCoach:e.target.checked})}/></label>
   </div>
   {showing&&<small className="row coach-live" role="status">
    <span className="on-display"/><span><b>Lüfttipp jetzt im Vollbild</b>{!expanded&&'Rechte Taste für 3 Std. Pause'}</span>
   </small>}
   {expanded&&<fieldset className="coach-detail" disabled={busy} aria-label="Lüftcoach und Wetterort">
    <p>{advice?.reason||'Der Lüftcoach vergleicht Temperatur und Luftfeuchte drinnen und draussen.'}</p>
    {outside&&room&&<table>
     <thead><tr><td/><th scope="col">Drinnen</th><th scope="col">Draussen</th></tr></thead>
     <tbody>
      <tr><th scope="row">Temperatur</th><td>{degrees(room.temperature)} °C</td><td>{degrees(outside.temperature)} °C</td></tr>
      <tr><th scope="row">Luftfeuchte</th><td>{room.humidity} %</td><td>{outside.humidity} %</td></tr>
      <tr><th scope="row">Wassergehalt</th><td>{room.absolute.toFixed(1)} g/m³</td><td>{outside.absolute.toFixed(1)} g/m³</td></tr>
     </tbody>
    </table>}
    <strong>Wetterort für dieses Display</strong>
    <Lookup settings={s} kind="weather" choose={change}/>
    <small className="coach-screen">
     <Monitor/><span><b>Vollbild</b> · Tagsüber bis zu 15 Min. über der Karte, auch ohne Widget. Neue Post geht vor.</span>
     <Clock3/><span><b>Rechte Taste</b> · Tipp ausblenden und 3 Std. pausieren</span>
     {device.widgetsHidden?<Eye/>:<EyeOff/>}<span><b>Mittlere Taste</b> · Widgets und Lüfttipps {device.widgetsHidden?'wieder anzeigen':'ausblenden'}</span>
    </small>
   </fieldset>}
 </section>
}
