import type {ReactNode} from 'react'
import {Brush,CalendarClock,ChevronDown,Download,Droplets,Ellipsis,Expand,Eye,Heart,ImagePlus,Monitor,PenLine,Send,Share,Sticker,Thermometer,Type,Undo2,Wind,type LucideIcon} from 'lucide-react'
import {sender,recipient,nameOf,other,type Account} from '../lib/model.ts'
import {Dialog} from './common.tsx'
import {HeartGuide} from './Paper.tsx'

function Journey(){
 return <svg className="journey" viewBox="0 0 340 114" aria-hidden="true">
  <g transform="rotate(-7 72 58)">
   <rect x="18" y="22" width="110" height="74" rx="7" fill="#fff" stroke="#c9d7ce"/>
   <image href="/otter.webp" x="24" y="33" width="98" height="59"/>
   <Heart x="64" y="30" size={18} color="#b4382d" strokeDasharray="2 4"/>
   <PenLine x="95" y="11" size={33} color="#174e43" fill="#ffedbe" strokeWidth={1.6}/>
  </g>
  <path d="M131 63C168 93 143 28 164 59Q172 70 186 52" fill="none" stroke="#417261" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 5"/>
  <Send x="177" y="21" size={27} color="#174e43" fill="#fff" strokeWidth={1.8} transform="rotate(12 190 34)"/>
  <rect x="214" y="21" width="108" height="74" rx="7" fill="#fff" stroke="#9fb6aa" strokeWidth="2"/>
  <image href="/otter.webp" x="222" y="33" width="92" height="55"/>
  <Heart x="260" y="29" size={16} color="#b4382d" fill="#cf514b"/>
 </svg>
}

export function Topic({icon:Icon,title,children}:{icon:LucideIcon;title:string;children:ReactNode}){
 return <details name="guide" onToggle={e=>{if(e.currentTarget.open)e.currentTarget.scrollIntoView({block:'nearest'})}}>
  <summary><Icon/>{title}<ChevronDown/></summary>
  {children}
 </details>
}

function Guide({partner}:{partner:string}){
 return <>
  <Journey/>
  <p>Zeichne eine Karte und tippe auf <strong>Senden</strong>. Sie erscheint auf dem Display von {partner}.</p>
  <div className="help-topics">
   <Topic icon={PenLine} title="Zeichnen und zoomen">
    <p><Brush/>Wähle einen Stift, eine Farbe und die Strichstärke. Der Pfeil zurück macht den letzten Strich rückgängig.</p>
    <p><Expand/>Zwei Finger verschieben und zoomen das Blatt. «Detail» zeigt einen Ausschnitt, «Ganzes Bild» die ganze Karte. «Mehr Platz» blendet die Navigation aus.</p>
    <p><Undo2/>Am Computer mit gedrückter Leertaste verschieben. Mit ⌘ Z oder Strg Z rückgängig machen.</p>
   </Topic>
   <Topic icon={Sticker} title="Fotos, Text und Sticker">
    <div className="help-sample" aria-hidden="true">
     <span className="sticker-frame"><img src="/otter.webp" width="90" height="54" alt=""/></span>
     <span className="text-frame">Für dich</span>
    </div>
    <p><ImagePlus/>Mit + fügst du weitere Fotos ein. Tippe ein Foto an oder wechsle mit dem Ebenensymbol. Mit zwei Fingern änderst du die Grösse. Unter «Foto zuschneiden» kannst du den Ausschnitt jederzeit ändern oder mit «Ganzes Foto» zurücksetzen.</p>
    <p><Sticker/>Mit «Sticker hochladen» teilst du eine Vorlage mit {partner}. Den Hintergrund kannst du entfernen. Ziehe am runden Griff, um den Sticker zu vergrössern. Mit + fügst du weitere ein.</p>
    <p><Type/>Tippe auf den Text, um ihn zu ändern. Verschiebe ihn am Rahmen. Am rechten Rand änderst du die Breite.</p>
   </Topic>
   <Topic icon={CalendarClock} title="Senden und planen">
    <p><Eye/>Das Auge zeigt die Karte in den sechs Displayfarben. Nach dem Senden kannst du gleich weiterzeichnen.</p>
    <p><CalendarClock/>Wähle Datum und Uhrzeit neben «Senden». Bis dahin siehst nur du die Karte unter «Post» und kannst sie verschieben oder löschen.</p>
    <div className="post-status help-status">
     <span><Send/>Unterwegs</span>
     <span><span className="on-display"/>Auf dem Display</span>
    </div>
   </Topic>
   <Topic icon={Download} title="Eine Kopie sichern">
    <p><Ellipsis/>Unter «Zeichnen» die drei Punkte öffnen. «Als gemeinsamen Sticker speichern» legt die Karte in eure Sammlung. Der Entwurf bleibt in diesem Browser.</p>
    <p><Share/>Wähle «Auf diesem Gerät sichern». Auf dem iPhone oder iPad über «Teilen» das Bild sichern. Am Computer «PNG herunterladen» wählen.</p>
   </Topic>
   <Topic icon={Monitor} title="Die drei Tasten am Display">
    <div className="help-keys">
     <span><b>Links</b>1 Stunde live</span>
     <span><b>Mitte</b>Widgets an/aus</span>
     <span><b>Rechts</b>Post holen</span>
    </div>
    <p>Rechts fünf Sekunden drücken, um das Display zu leeren und zu pausieren. Eine beliebige Taste weckt es wieder auf.</p>
    <p>Auf Akku ist von 1 bis 5 Uhr Ruhe. Unter «Mein Display» zeigt ein Tipp auf den Akku mehr Details.</p>
   </Topic>
   <Topic icon={Wind} title="Raumklima und Lüftcoach">
    <p><Thermometer/>Unter «Display» siehst du die Messwerte am Rahmen. Beim Laden kann es dort etwas wärmer sein als im Raum.</p>
    <p><Droplets/>Der Taupunkt ist die Temperatur, ab der sich an einer kalten Fläche Wasser bilden kann.</p>
    <p><Wind/>Unter «Display» kannst du den Lüftcoach ausschalten und deinen Wetterort wählen. Der Coach prüft, ob Lüften trocknet oder kühlt. Der Rahmen misst kein CO₂.</p>
    <p><Monitor/>Tagsüber erscheint ein Lüfttipp bis zu 15 Min. im Vollbild, auch ohne Widget. Neue Post geht vor. Drücke rechts kurz für 3 Std. Pause.</p>
    <p><Thermometer/>Unter «Widgets» kannst du Raumklima neben der Karte einblenden. Wenn die nächste Messung nach einem Tipp weiterhin zu feucht oder warm ist, steht dort ein kurzer Hinweis.</p>
   </Topic>
  </div>
 </>
}

export default function Help({account,close,skip}:{account:Account;close:()=>void;skip:()=>void}){
 const first=account.me===recipient&&account.phase===0
 return <Dialog title="So geht’s" close={close}>
  <div className="stack help">
   {account.phase===4?<Guide partner={nameOf(other(account.me))}/>:first?<><div className="gift-picture">
    <img src="/otter.webp" alt="Das Herz gehört in die Lücke über den Pfoten der Otter."/><HeartGuide/>
   </div>
    <p><Brush/>Tippe auf «Herz zeichnen» und fahre mit dem Finger der gepunkteten Linie nach.</p>
    <p><Heart/>Das Herz oben blendet die Hilfslinie ein und aus. Sie bleibt auf deinem Handy.</p>
    <p><Send/>Tippe unten auf «An {nameOf(sender)} senden». Dein Herz erscheint auf dem Display von {nameOf(sender)}.</p>
   </>:<>
    <Journey/>
    {account.phase===0?<p>Dein Display bleibt weiss, bis {nameOf(recipient)} das Bild schickt. Dann kannst du hier antworten.</p>:
     <><p><PenLine/>Mit «Weiterzeichnen» kannst du das Bild von {nameOf(recipient)} ergänzen.</p><p><Send/>Tippe unten auf «An {nameOf(recipient)} senden».</p></>}
   </>}
   <button className="primary" onClick={close}>Fertig</button>
   {account.phase<4&&<button className="link" onClick={skip}>Einführung beenden</button>}
  </div>
 </Dialog>
}
