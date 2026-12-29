import {dayIndex} from '../lib/visibility.ts'
import type {Settings} from '../lib/model.ts'
import {bounds,line,paragraph,width} from './typeset.ts'
import {beside,header} from './section.ts'

const heart='<path fill="red" d="M50 86Q-3 48 17 24Q32 8 50 29Q70 8 84 26Q101 49 50 86Z"/>'
const symbols={
 heart,
 tree:'<path d="M50 74V92" stroke-width="12"/><path fill="lime" d="M50 8L24 42H34L13 75H87L66 42H76Z"/><path stroke="yellow" d="M34 54L62 43M26 69L70 55"/>',
 cake:'<path fill="yellow" d="M14 42H86V86H14Z"/><path fill="white" d="M14 44Q26 35 38 44Q50 35 62 44Q74 35 86 44V62Q74 72 62 62Q50 72 38 62Q26 72 14 62Z"/><path stroke="blue" d="M32 40V27M50 40V27M68 40V27"/><path stroke="red" d="M32 17V13M50 17V13M68 17V13"/>',
 plane:'<path fill="blue" d="M85 12Q96 21 69 45L77 79L66 87L48 61L29 75L30 88L21 90L16 76L5 68L11 62L25 64L39 46L10 27L18 18L56 29Q77 7 85 12Z"/>',
 star:'<path fill="yellow" d="M50 5L64 34L95 38L72 60L78 92L50 77L22 92L28 60L5 38L36 34Z"/>',
 calendar:'<rect x="12" y="19" width="76" height="70" rx="9"/><path d="M12 40H88M31 10V28M69 10V28"/><path stroke="red" d="M33 61L46 74L69 52"/>'
}
const icon=(x:number,y:number,size:number,key:Settings['symbol'])=>'<g transform="translate('+x+' '+y+') scale('+size/100+')" fill="white" stroke="black" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">'+symbols[key]+'</g>'
const months=['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember']
export const dateText=(day:string)=>Number(day.slice(8,10))+'. '+months[Number(day.slice(5,7))-1]

export const monthText=(day:string)=>months[Number(day.slice(5,7))-1]+' '+day.slice(0,4)
export function monthGrid(day:string,w:number,top:number,h:number){
 const date=new Date(day)
 const first=new Date(day.slice(0,8)+'01')
 const offset=(first.getUTCDay()+6)%7
 const count=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()
 // Keep the 24 px marker clear of adjacent weeks, even in a six-row month.
 const step=Math.min(29,Math.floor((h-top-17)/Math.ceil((offset+count)/7)))
 if(step<25)return ''
 const middle=(i:number)=>Math.round(w*(i%7+.5)/7)
 let svg=['Mo','Di','Mi','Do','Fr','Sa','So'].map((label,i)=>line(middle(i),top,24,label,'label','blue','middle')).join('')
 for(let i=0;i<count;i++){
  const x=middle(offset+i),y=top+(1+Math.floor((offset+i)/7))*step,today=i+1===date.getUTCDate()
  if(today)svg+='<circle cx="'+x+'" cy="'+(y+5)+'" r="12" fill="red"/>'
  svg+=line(x,y,22,String(i+1),'strong',today?'white':'black','middle')
 }
 return svg
}

export function countdown(s:Settings,day:string,w:number,h:number){
 const n=dayIndex(s.eventDate)-dayIndex(day)
 const amount=n===0?'Heute':n===1?'1 Tag':n+' Tage'
 const when=dateText(s.eventDate)+' '+s.eventDate.slice(0,4)
 const text=width(amount,'hero')<=w?'hero':width(amount,'value')<=w?'value':'title'
 if(w>500){
  const size=h-6,face=width(amount,'hero')<=220?'hero':'value'
  const x=size+width(amount,face)+42,room=w-x
  const title=paragraph(0,0,room,h-28,s.event,['title','lead','strong','label'])
  return icon(0,3,size,s.symbol)+line(size+10,h/2-15,220,amount,face)+
   beside(x,h,{above:title.above,height:title.height+23,svg:title.svg+line(0,title.height+4,room,when,'strong')})
 }
 if(w<200){
  const title=paragraph(0,0,w,74,s.event,['title','lead','strong','body'])
  const top=184-title.height
  const amountY=top-Math.max(43,bounds(amount,text).below+1+title.above)
  const size=Math.min(64,amountY-34)
  return header('countdown',w,'Countdown')+icon(0,27,size,s.symbol)+
   line(0,amountY,w,amount,text)+'<g transform="translate(0 '+top+')">'+title.svg+'</g>'+line(0,201,w,when,'strong')
 }
 return header('countdown',w,'Countdown',when)+icon(w-54,33,54,s.symbol)+
  line(0,29,w-60,amount,width(amount,'title')<=w-60?'title':'lead')+
  paragraph(0,58,w-58,38,s.event,['lead','strong','body','caption']).svg
}

export function animal(s:Settings,day:string,code:number|undefined,w:number,h:number){
 const n=dayIndex(day)
 const duck=s.pet==='duck'||s.pet==='both'&&n%2===1
 const cell=(s.pet==='both'?Math.floor(n/2):n)%8+(duck?8:0)
 const weather=code===undefined?'cloud':code<=1?'sun':code>=68&&code<=77||code===85||code===86?'snow':code>=51?'rain':'cloud'
 const date=new Date(day)
 const weekday=['Sonntag','Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag'][date.getUTCDay()]
 const tall=w<200,large=h>300
 const size=tall?w:h
 const left=tall?0:w>500?Math.round((w-size)/2):0,top=tall?large?60:32:0
 let svg=''
 if(large){
  svg=header('animal',w,weekday,String(date.getUTCFullYear()))+line(0,30,w,dateText(day),'title')
  svg+=monthGrid(day,w,258,h)
 }else if(tall){
  const name=dateText(day)
  const stamp=width(weekday,'label')+width(name,'caption')<=w-37?name:name.replace(/( [A-Za-zÄÖÜäöü]{3}).+$/,'$1.')
  svg=header('animal',w,weekday,stamp)
 }
 else if(w>500)svg=line(left-22,36,left-28,weekday,'title','black','end')+line(w-left+22,36,left-25,dateText(day),'title')
 else svg=line(size+14,24,w-size-14,weekday,'strong','blue')+line(size+14,52,w-size-14,dateText(day),'lead')
 return {weather,cell,left,top,size,svg}
}
