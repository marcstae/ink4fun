import {line,width} from './typeset.ts'
import {header,rule} from './section.ts'
import type {Weather} from './sources.ts'

function icon(code:number,night:boolean,x:number,y:number,size:number){
 const clear=code<=1,cloud=code!==0
 let body=''
 if(clear||code===2){
  const sky=night?'<path d="M32 7a14 14 0 1 0 9 21A15 15 0 0 1 32 7Z" fill="yellow" stroke="black"/>':
   '<circle cx="26" cy="26" r="14" fill="yellow" stroke="black"/><path d="M26 1v6m0 38v6M1 26h6m38 0h6M8 8l5 5m26 26l5 5M8 44l5-5m26-26l5-5" stroke="black"/>'
  body+=cloud?'<g transform="scale(.8)">'+sky+'</g>':sky
 }
 if(cloud){
  const dy=code<=3?7:0
  body+='<path transform="translate(0 '+dy+')" d="M12 32a9 9 0 1 1 2-18 13 13 0 0 1 25 4 7 7 0 1 1 0 14Z" fill="white" stroke="black"/>'
  if(code===45||code===48)body+='<path d="M4 39h31m-20 7h31" stroke="blue"/>'
  else if(code>=95)body+='<path d="M25 22l-9 17h10l-3 11 13-19h-9l4-9Z" fill="yellow" stroke="black" stroke-width="2"/>'
  else if((code>=71&&code<=77)||code===85||code===86)body+='<path d="M12 37v12m-5-9 10 6m0-6-10 6m30-9v12m-5-9 10 6m0-6-10 6" stroke="blue" stroke-width="2.5"/>'
  else if(code>=51)body+='<path d="M15 39l-4 9m16-9-4 9m16-9-4 9" stroke="blue" stroke-width="4"/>'
 }
 return '<g transform="translate('+x+','+y+') scale('+size/52+')" stroke-width="'+Math.max(2.3,86/size)+'" stroke-linecap="round" stroke-linejoin="round" fill="none">'+body+'</g>'
}
type Day=Weather['days'][number]
const weekday=(d:Day)=>['So','Mo','Di','Mi','Do','Fr','Sa'][new Date(d.date).getUTCDay()]
function range(d:Day,x:number,y:number,w:number){
 const room=w/2-3
 const face=Math.max(width(d.min+'°','strong'),width(d.max+'°','strong'))<=room?'strong':'label'
 return line(x,y,room,d.min+'°',face,'blue','end')+line(x+6,y,room,d.max+'°',face,'red')
}
function windRain(a:Weather,x:number,y:number,w:number){
 const dx=Math.round(w*.43)
 const rain=a.days[0].rain+' %',wind=a.wind+' km/h'
 return '<g transform="translate('+x+' '+y+')"><path d="M7 0Q-5 15 7 15Q19 15 7 0" fill="blue"/>'+
  '<path transform="translate('+dx+' 0)" d="M0 5h11a2 2 0 1 0-2-2 M0 8h17 M1 11h10a2 2 0 1 1-2 2" stroke="black" stroke-width="2" fill="none"/></g>'+
  line(x+19,y+3,dx-21,rain,width(rain,'strong')<=dx-21?'strong':'label')+
  line(x+dx+23,y+3,w-dx-23,wind,width(wind,'strong')<=w-dx-23?'strong':'label')
}

export function weatherBox(a:Weather,place:string,w:number,h:number){
 const [today,...days]=a.days,temperature=a.degrees+'°',feels='Gefühlt '+a.feels+'°'
 if(w>200){
  const future=w>500,split=future?293:w
  const temp=width(temperature,'value')>74?'title':'value'
  return header('weather',split,place,a.time)+icon(a.code,a.night,0,29,43)+line(48,35,split-200,temperature,temp)+
   line(0,77,113,a.state,'strong')+line(split-150,32,150,feels)+
   line(split-150,54,150,today.min+'° bis '+today.max+'°','strong')+windRain(a,split-150,75,150)+
   (future?forecast(days,split+20,0,w-split-20,h):'')
 }
 const head=header('weather',w,place,width(place,'label')+width(a.time,'caption')<=w-37?a.time:'')
 const big=h>300
 const sz=big?74:50
 let svg=head+icon(a.code,a.night,0,big?43:28,sz)
 if(big){
  svg+=line(w,61,w-sz-4,temperature,width(temperature,'hero')<=w-sz-4?'hero':'value','black','end')+
   line(0,138,w,a.state,'title')+line(0,171,w,feels,'lead')+
   line(0,204,w,'Tief '+today.min+'°    Hoch '+today.max+'°','strong')+windRain(a,0,230,w)
  for(const [i,d] of days.entries()){
   const y=266+66*i
   svg+=rule(0,y,w)+line(0,y+26,34,weekday(d),'lead')+icon(d.code,false,36,y+13,40)+
    range(d,w-45,y+14,86)+line(w,y+37,80,d.rain+' %','body','blue','end')
  }
  return svg
 }
 const size=width(temperature,'hero')<=75?'hero':width(temperature,'value')<=75?'value':'title'
 const top=53-(size==='hero'?15:size==='value'?12:8)
 return svg+line(54,top,75,temperature,size)+line(w,36,44,today.max+'°','strong','red','end')+
  line(w,59,44,today.min+'°','strong','blue','end')+
  line(0,87,w-86,a.state,width(a.state,'strong')<=w-86?'strong':'label')+line(w,87,83,feels,'body','black','end')+windRain(a,0,108,w)+
  rule(0,137,w)+forecast(days,0,149,w,h-149)
}

function forecast(days:Day[],left:number,top:number,w:number,h:number){
 const unit=w/days.length,size=Math.min(48,h-39)
 return days.map((d,i)=>{
  const mid=Math.round(left+unit*(i+.5))
  return line(mid,top+1,unit-2,weekday(d),'strong','black','middle')+
   icon(d.code,false,mid-size/2,top+18,size)+range(d,mid-3,top+h-13,unit)
 }).join('')
}
