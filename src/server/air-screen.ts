import type {Advice,Climate,Reading} from '../lib/climate.ts'
import {swissTime} from '../lib/model.ts'
import {frameSize} from '../lib/panel.ts'
import {paint} from './render.ts'
import {line,type Ink} from './typeset.ts'

const hour=3600000
const degrees=(t:number)=>(Math.abs(t)<.05?'0.0':t.toFixed(1))+' °C'
const clock=(at:number)=>swissTime(at).slice(11)
const windowIcon=`<g fill="none" stroke="white" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
 <path d="M39 27H130V137H39Z M39 27L96 49V116L39 137 M77 83L84 81"/>
 <path d="M183 49H149l10-10m-10 10 10 10 M196 82H149l10-10m-10 10 10 10 M183 115H149l10-10m-10 10 10 10"/>
</g>`

type Point={at:number;value:number}
function graph(points:Point[],now:number,cool:boolean,reference:number,ink:Ink){
 const span=cool?12:Math.min(12,Math.ceil((now-points[0].at)/hour))
 const start=cool?now:now-span*hour
 const values=points.map(p=>p.value)
 const unit=cool?'°':'%'
 const low=Math.max(cool?-45:0,Math.floor((Math.min(reference,...values)-1)/5)*5)
 const high=Math.min(cool?65:100,Math.ceil((Math.max(reference,...values)+1)/5)*5)
 const x=(p:Point)=>Math.round(469+285*(p.at-start)/(span*hour))
 const y=(value:number)=>Math.round(352-(value-low)*118/(high-low))
 let svg=''
 for(const v of [high,low]){
  svg+=line(454,y(v)-5,52,v+unit,'caption','black','end')+
   '<path d="M469 '+y(v)+'h285" stroke="black" stroke-dasharray="1 5"/>'
 }
 svg+='<path d="M469 '+y(reference)+'h285" stroke="black" stroke-dasharray="5 5"/>'
 for(const [i,p] of points.entries()){
  const prev=points[i-1]
  // Night-time gaps in sensor readings must stay blank. Forecast values are hourly.
  if(prev&&p.at>prev.at&&p.at-prev.at<=(cool?hour:hour*2+10*60000))
   svg+='<path d="M'+x(prev)+' '+y(prev.value)+' L'+x(p)+' '+y(p.value)+'" stroke="'+ink+'" stroke-width="4"/>'
  svg+='<circle cx="'+x(p)+'" cy="'+y(p.value)+'" r="'+(i===(cool?0:points.length-1)?6:2.5)+'" fill="'+ink+'"/>'
 }
 return svg+line(469,365,85,cool?'Jetzt':'Vor '+span+' h','label')+
  line(611,365,94,cool?'In 6 h':span===1?'Vor 30 Min.':'Vor '+span/2+' h','caption','black','middle')+
  line(754,365,85,cool?'In 12 h':'Jetzt','label','black','end')
}

export function airMarkup(c:Climate,a:Advice,history:Reading[],hours:Pick<Reading,'at'|'temperature'>[],now:number){
 const cool=a.kind==='cool',out=a.outdoor
 const ink=cool?'lime':a.urgent?'red':'blue'
 const action=cool?'Gegenüberliegende Fenster öffnen':'Fenster '+a.minutes+' Minuten weit öffnen'
 const why=cool?'Draussen ist es '+degrees(c.temperature-out.temperature)+' kühler.':
  a.wallHumidity>=80?'Kalte Wände können feucht werden.':'Die Raumluft ist feucht.'
 let svg='<path fill="'+ink+'" d="M0 0H800V164H0Z"/>'+windowIcon+
  line(230,25,390,'Jetzt lüften','banner','white')+line(764,35,140,clock(c.at)+' Uhr','lead','white','end')+
  line(230,87,534,action,'title','white')+line(230,125,534,why+(a.rain?' Auf Niederschlag achten.':''),'strong','white')

 const inside=cool?c.temperature:c.absolute,outside=cool?out.temperature:out.absolute
 const from=Math.min(0,outside),span=inside*1.08-from
 const zero=Math.round(-from*328/span)
 function bar(y:number,label:string,value:number,reading:typeof out){
  const w=Math.round(328*value/span)
  const note=cool?reading.humidity+' % Luftfeuchte':degrees(reading.temperature)+'   ·   '+reading.humidity+' % Luftfeuchte'
  return line(36,y,130,label,'strong')+line(368,y-4,188,cool?degrees(value):value.toFixed(1)+' g/m³','lead','black','end')+
   '<rect x="37" y="'+(y+25)+'" width="330" height="15" rx="5" stroke="black" fill="white" stroke-width="2"/>'+
   (w?'<rect x="'+(38+zero+Math.min(0,w))+'" y="'+(y+26)+'" width="'+Math.abs(w)+'" height="13" rx="4" fill="'+ink+'"/>':'')+
   (zero?'<path d="M'+(38+zero)+' '+(y+22)+'v21" stroke="black" stroke-width="2"/>':'')+
   line(36,y+51,332,note)
 }
 svg+=line(36,192,332,cool?'Temperatur':'Wasser in der Luft','lead')+
  bar(238,'Drinnen',inside,c)+bar(329,'Draussen',outside,out)

 const points:Point[]=cool?[{at:now,value:outside},...hours.filter(p=>p.at>now&&p.at<=now+12*hour)
  .map(p=>({at:p.at,value:p.temperature}))]:history.map(p=>({at:p.at,value:p.humidity}))
 const first=points[0],last=points.at(-1)
 if(first&&last&&points.length>=3&&last.at-first.at>=(cool?6:1)*hour){
  svg+=line(418,192,232,cool?'Aussentemperatur':'Luftfeuchte im Raum','lead')+
   line(764,192,108,cool?degrees(outside):c.humidity+' %','lead',ink,'end')+
   graph(points,now,cool,cool?inside:60,ink)+
   '<path d="M419 400h34" stroke="black" stroke-dasharray="5 5"/>'+
   line(462,395,304,cool?'Drinnen '+degrees(inside):'60 % Luftfeuchte','caption')
 }else{
  const stats=cool?[['Drinnen',c.absolute.toFixed(1)+' g/m³'],['Draussen',out.absolute.toFixed(1)+' g/m³']]:
   [['Taupunkt',c.dewPoint==null?'–':degrees(c.dewPoint)],['Kalte Ecke','ca. '+degrees(a.wallTemperature)]]
  svg+=line(418,192,346,cool?'Wasser in der Luft':'An der Wand','lead')
  for(const [i,[key,value]] of stats.entries()){
   svg+=line(418,238+i*48,158,key,'strong')+line(764,234+i*48,181,value,'lead','black','end')
  }
  svg+=line(418,343,346,cool?'Beim Querlüften zieht die kühlere':'Die Temperatur der kältesten Ecke')+
   line(418,367,346,cool?'Luft schneller durch den Raum.':'ist eine Schätzung.')
 }
 return svg+'<path stroke="black" d="M36 426.5H764"/>'+
  '<g stroke="black" stroke-width="2" fill="white"><circle cx="43" cy="453" r="6"/><circle cx="63" cy="453" r="6"/><circle cx="83" cy="453" r="6" fill="lime"/></g>'+
  line(103,447,378,'Rechte Taste · 3 Stunden ausblenden','strong')+
  line(764,447,280,'Zurück zur Karte gegen '+clock(now+15*60000),'body','black','end')
}

export async function airScreen(c:Climate,a:Advice,history:Reading[],hours:Pick<Reading,'at'|'temperature'>[]=[],now=c.at){
 const page=new Uint8Array(frameSize).fill(0x11)
 await paint(page,airMarkup(c,a,history,hours,now))
 return page
}
