import {swissTime} from '../lib/model.ts'
import type {Climate} from '../lib/climate.ts'
import {date,header,rule} from './section.ts'
import {line,width,type Face} from './typeset.ts'

const symbols={
 temperature:'<path d="M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0Z" fill="white" stroke="red" stroke-width="2"/><path stroke="red" stroke-width="2" d="M12 8v9"/><circle fill="red" cx="12" cy="18" r="3"/>',
 humidity:'<path d="M12 1C10 5 4 10 4 14a8 8 0 0 0 16 0c0-4-6-9-8-13Z" fill="blue"/><path d="M8 14q0 3 3 4" fill="none" stroke="white" stroke-width="2" stroke-linecap="round"/>',
 wind:'<path d="M2 8h10a3 3 0 1 0-3-3 M2 12h17a3 3 0 1 0-2-5 M5 16h8a3 3 0 1 1-3 3" fill="none" stroke="blue" stroke-width="2" stroke-linecap="round"/>'
}
const icon=(key:keyof typeof symbols,x:number,y:number)=>'<g transform="translate('+x+' '+y+')">'+symbols[key]+'</g>'
const degrees=(n:number)=>(Math.abs(n)<.05?'0.0':n.toFixed(1))+' °C'

export function climateBox(c:Climate|undefined,w:number,h:number,coach:boolean){
 const side=w<200,wide=w>500,strip=h===72
 const time=c?swissTime(c.at):'',clock=c?.stale?'':time.slice(11)
 // A recommendation on its own belongs to the full-screen coach. Only a
 // subsequent measurement can earn the small, non-intrusive reminder.
 const hint=coach&&c?.followUp&&!c.stale&&c.followUp===c.advice?.kind&&!c.advice.tail
  ?c.followUp==='cool'?'Noch warm':c.humidity>=62?'Noch feucht':'Lüften hilft':''
 const t=c?degrees(c.temperature):'– °C',rh=(c?.humidity??'–')+' %'
 const dew=c?.dewPoint==null?'–':degrees(c.dewPoint)
 const stamp=date(time)+' · '+time.slice(11)
 const reminder=(x:number,y:number)=>icon('wind',x,y-5)+line(x+28,y,99,hint,'strong','blue')
 const dewLine=(x:number,y:number,span:number)=>line(x,y,span-74,'Taupunkt')+line(x+span,y,74,dew,'strong','black','end')
 function value(k:'temperature'|'humidity',x:number,y:number,span:number,f:Face){
  const text=k==='temperature'?t:rh
  return icon(k,x,y+(f==='value'?1:-2))+line(x+29,y,span-29,text,width(text,f)<=span-29?f:'title')
 }
 function extra(x:number,y:number,span:number){
  if(!c)return line(x,y+9,span,'Noch keine Messung','strong')
  if(c.stale)return line(x,y,span,'Letzte Messung','strong','red')+line(x,y+28,span,stamp)
  return (hint?reminder(x,y):line(x,y,span,'Wassergehalt'))+
   line(x,y+22,span,c.absolute.toFixed(1)+' g/m³','lead')
 }
 if(strip){
  return '<g transform="translate(0 '+(clock?7:24)+')">'+header('climate',148,'Raumklima')+'</g>'+
   line(30,44,112,clock&&clock+' Uhr','body')+rule(148,3,1,66)+value('temperature',161,22,165,'value')+
   value('humidity',326,22,148,'value')+line(483,12,90,'Taupunkt')+line(483,40,90,dew,'lead')+
   rule(576,3,1,66)+extra(594,14,w-594)
 }
 const head=header('climate',wide?276:w,'Raumklima',clock)
 if(side){
  return head+value('temperature',0,42,w,'value')+value('humidity',0,88,w,'value')+
   dewLine(0,132,w)+rule(0,159,w)+extra(0,173,w)
 }
 const main=head+value('temperature',0,37,139,'title')+value('humidity',152,37,124,'title')
 if(wide)return main+dewLine(0,78,276)+rule(300,1,1,h-2)+extra(326,26,w-326)
 if(!c)return main+line(0,77,w,'Noch keine Messung','strong')
 if(c.stale)return main+line(0,77,w,'Stand '+stamp,'strong','red')
 return main+(hint?reminder(0,77)+dewLine(132,77,w-132):dewLine(0,77,w))
}
