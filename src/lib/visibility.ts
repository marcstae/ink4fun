import {swissTime,widgetLimit,type Settings,type Widget} from './model.ts'

export const dayIndex=(day:string)=>Date.parse(day)/86400000
export function eligibleWidgets(s:Settings,now:number){
 if(s.layout==='full')return []
 const wall=swissTime(now),day=wall.slice(0,10),hour=Number(wall.slice(11,13)),month=Number(day.slice(5,7))
 const weekend=[0,6].includes(new Date(day).getUTCDay())
 const days=dayIndex(s.eventDate)-dayIndex(day)
 return s.order.filter(k=>{
  if(!s[k]||k==='countdown'&&!(days>=0))return false
  if(!s.smart||s.pinned.includes(k))return true
  switch(k){
   case 'departures':return !weekend&&hour>=6&&hour<9
   case 'snow':case 'ski':case 'avalanche':return month>=11||month<=4
   case 'water':return month>=5&&month<=9
   case 'countdown':return days<=30
   default:return true
  }
 })
}
// Reserve pins first, without moving them out of the user's chosen order.
export function todayOrder(s:Settings,available:Widget[],day:string){
 if(available.length<=widgetLimit)return available
 const fixed=available.filter(k=>s.pinned.includes(k))
 const rest=available.filter(k=>!s.pinned.includes(k))
 const room=widgetLimit-fixed.length
 if(!s.smart||!room)fixed.push(...rest.slice(0,room))
 else{
  const priority:Widget[]=['avalanche','departures','countdown']
  const first=priority.filter(k=>rest.includes(k))
  fixed.push(...[...first,...rest.filter(k=>!first.includes(k))].slice(0,room-1))
  const rotating=rest.filter(k=>!fixed.includes(k))
  fixed.push(rotating[dayIndex(day)%rotating.length])
 }
 return available.filter(k=>fixed.includes(k))
}
