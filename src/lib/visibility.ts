import {swissTime,widgetLimit,type Settings,type Widget} from './model.ts'

export const dayIndex=(day:string)=>Date.parse(day)/86400000
export function eligibleWidgets(s:Settings,now:number){
 if(s.layout==='full')return []
 const wall=swissTime(now),day=wall.slice(0,10),hour=Number(wall.slice(11,13)),month=Number(day.slice(5,7))
 const weekend=[0,6].includes(new Date(day).getUTCDay())
 const days=dayIndex(s.eventDate)-dayIndex(day)
 return s.order.filter(k=>{
  if(!s[k]||k==='countdown'&&!(days>=0))return false
  if(!s.smart)return true
  switch(k){
   case 'departures':return !weekend&&hour>=6&&hour<9
   case 'snow':case 'ski':case 'avalanche':return month>=11||month<=4
   case 'water':return month>=5&&month<=9
   case 'waste':return hour>=18
   case 'countdown':return days<=30
   default:return true
  }
 })
}
// Reserve a daily change after urgent information. Keep the chosen order within the selection.
export function todayOrder(s:Settings,available:Widget[],day:string){
 if(!s.smart||available.length<=widgetLimit)return available.slice(0,widgetLimit)
 const priority:Widget[]=['warnings','avalanche','waste','departures','countdown']
 const first=priority.filter(k=>available.includes(k))
 const fixed=[...first,...available.filter(k=>!first.includes(k))].slice(0,widgetLimit-1)
 const rest=available.filter(k=>!fixed.includes(k))
 const pick=rest[dayIndex(day)%rest.length]
 return available.filter(k=>fixed.includes(k)||k===pick)
}
