import {widgetTitles} from '../lib/model.ts'
import {at,belowBadge,beside,date,header,rule} from './section.ts'
import {line,paragraph,width,type Face} from './typeset.ts'
import type {Sport} from './sport.ts'

const two=(n:number)=>String(n).padStart(2,'0')
const duration=(sec:number)=>Math.floor(sec/3600)+':'+two(Math.floor(sec/60)%60)+':'+two(sec%60)
const count=(n:number)=>n.toLocaleString('de-CH')
const distance=(m:number)=>m<1000?m+' m':(m/1000).toFixed(2)+' km'
const parts=(...items:(string|false|undefined)[])=>items.filter((s):s is string=>!!s)
function details(w:number,y:number,items:string[],face:Face='strong'){
 const take=items.slice()
 while(take.length>1&&width(take.join(' · '),'label')>w)take.pop()
 const text=take.join(' · ')
 const sizes:Face[]=['value','title','lead','strong']
 return line(0,y,w,text,sizes.slice(sizes.indexOf(face)).find(f=>width(text,f)<=w)||'label')
}

export function sportTile(k:'garmin'|'coros',{activity:a,daily:d}:Sport,w:number,h:number){
 const brand=widgetTitles[k]
 const workout=parts(a?.distance!=null&&distance(a.distance),a?.duration!=null&&duration(a.duration),
  a?.ascent!=null&&count(a.ascent)+' Hm',a?.pulse!=null&&'Ø '+a.pulse+' bpm')
 const today=parts(d?.steps!=null&&count(d.steps)+' Schritte',d?.sleep!=null&&'Schlaf '+duration(d.sleep).slice(0,-3)+' h',
  d?.resting!=null&&'Ruhepuls '+d.resting,d?.battery!=null&&'Body Battery '+d.battery)
 const stamp=a?date(a.date)+a.date.slice(2,4):'Heute'
 const title=a?.sport||'Tageswerte',values=a?workout:today
 if(!values.length)return
 if(w>500){
  if(a&&d){
   const span=Math.floor((w-30)/2),y=h===72?30:37
   const block=(items:string[])=>details(span,y,items.slice(0,1),'title')+details(span,y+27,items.slice(1))
   return header(k,span,brand+' · '+title,stamp)+block(workout)+rule(span+15,3,1,h-6)+
    at(span+30,0,line(0,6,span,'Heute','lead')+block(today))
  }
  const x=236,room=w-x
  return header(k,x-28,brand,stamp)+paragraph(0,32,x-28,h-32,title,['title','lead','strong']).svg+
   beside(x,h,{height:values.length>1?53:30,svg:details(room,0,values.slice(0,1),'title')+details(room,33,values.slice(1),'lead')})
 }
 const head=header(k,w,brand,stamp)
 if(w>200){
  if(a&&d)return head+line(0,belowBadge(title),w,title,'lead')+details(w,54,workout)+details(w,78,['Heute '+today[0],...today.slice(1)])
  const first=title+' · '+values[0]
  if(width(first,'lead')>w)return head+line(0,belowBadge(title),w,title,'lead')+details(w,54,values.slice(0,1),'lead')+details(w,78,values.slice(1))
  return head+line(0,31,w,first,'lead')+paragraph(0,58,w,38,values.slice(1).join(' · '),['strong','label']).svg
 }
 if(a&&d)return head+line(0,33,w,title,'lead')+details(w,58,workout.slice(0,1),'title')+details(w,85,workout.slice(1))+
  rule(0,111,w)+line(0,123,w,'Heute','lead')+details(w,148,today.slice(0,1),'title')+
  details(w,176,today.slice(1,2))+details(w,197,today.slice(2))
 return head+line(0,38,w,title,'lead')+details(w,70,values.slice(0,1),'value')+
  values.slice(1).map((v,i)=>details(w,116+i*31,[v],'lead')).join('')
}
