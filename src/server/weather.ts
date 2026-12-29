import {line,width} from './typeset.ts'
import {header,rule} from './section.ts'
import type {Weather} from './sources.ts'

function icon(code:number,night:boolean,x:number,y:number,size:number){
 const cloud=code!==0
 let body=''
 if(code<=2){
  const sky=night?'<path d="M32 7a14 14 0 1 0 9 21A15 15 0 0 1 32 7Z" fill="yellow" stroke="black"/>':
   '<circle cx="26" cy="26" r="14" fill="yellow" stroke="black"/><path d="M26 2v5m0 38v5M2 26h5m38 0h5M8 8l5 5m26 26l5 5M8 44l5-5m26-26l5-5" stroke="black"/>'
  body+=cloud?'<g transform="translate(1 1) scale(.72)">'+sky+'</g>':sky
 }
 if(cloud){
  const pos=code===1?'translate(13 21) scale(.78)':code===2?'translate(0 13)':code===3?'translate(0 8)':'translate(0 0)'
  body+='<path transform="'+pos+'" d="M12 32a9 9 0 0 1 0-18C16 -1 36 0 39 16H40a8 8 0 0 1 0 16Z" fill="white" stroke="black"/>'
  if(code===45||code===48)body+='<path d="M4 39h31m-20 7h31" stroke="blue"/>'
  else if(code>=95)body+='<path d="M25 22l-9 17h10l-3 11 13-19h-9l4-9Z" fill="yellow" stroke="black" stroke-width="2"/>'
  else if((code>=68&&code<=77)||code===85||code===86)body+='<path d="M14 36v14m-6-11 12 7m0-7-12 7m30-10v14m-6-11 12 7m0-7-12 7" stroke="blue" stroke-width="2.1"/>'
  else if(code>=51)body+='<path d="M15 39l-4 9m16-9-4 9m16-9-4 9" stroke="blue" stroke-width="4"/>'
 }
 return '<g transform="translate('+Math.round(x)+','+Math.round(y)+') scale('+size/52+')" stroke-width="'+Math.max(2.7,94/size)+'" stroke-linecap="round" stroke-linejoin="round" fill="none">'+body+'</g>'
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
 return '<g transform="translate('+x+' '+y+')"><path d="M0 8Q1 1 8 1Q15 1 16 8Q14 6 11 8Q8 6 5 8Q2 6 0 8Z" fill="blue"/>'+
  '<path d="M8 1v12a2 2 0 0 1-4 0" fill="none" stroke="blue" stroke-width="2" stroke-linecap="round"/>'+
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
   line(0,77,113,a.state,'strong')+line(split-150,32,150,feels,'strong')+
   line(split-150,54,150,today.min+'° bis '+today.max+'°','strong')+windRain(a,split-150,75,150)+
   (future?rule(split+10,3,1,h-6)+forecast(days,split+20,0,w-split-20,h):'')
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
    range(d,w-45,y+14,86)+line(w,y+37,80,d.rain+' %','strong','blue','end')
  }
  return svg
 }
 const size=width(temperature,'hero')<=75?'hero':width(temperature,'value')<=75?'value':'title'
 const top=53-(size==='hero'?15:size==='value'?12:8)
 return svg+line(54,top,75,temperature,size)+line(w,36,44,today.max+'°','strong','red','end')+
  line(w,59,44,today.min+'°','strong','blue','end')+
  line(0,87,w-86,a.state,width(a.state,'strong')<=w-86?'strong':'label')+line(w,87,83,feels,width(feels,'strong')<=83?'strong':'label','black','end')+windRain(a,0,108,w)+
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
