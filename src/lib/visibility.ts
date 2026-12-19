import {swissTime,widgetLimit,type Settings,type Widget} from './model.ts'

export const dayIndex=(day:string)=>Date.parse(day)/86400000
export function eligibleWidgets(s:Settings,now:number){
 if(s.layout==='full')return []
 const day=swissTime(now).slice(0,10)
 const enabled=s.order.filter(k=>s[k]&&(k!=='countdown'||s.eventDate>=day))
 const pinned=enabled.filter(k=>s.pinned.includes(k))
 return pinned.length===widgetLimit?pinned:enabled
}

// Time windows give priority only when there are more choices than places.
export function todayOrder(s:Settings,available:Widget[],now:number){
 if(available.length<=widgetLimit)return available
 const fixed=available.filter(k=>s.pinned.includes(k))
 let rest=available.filter(k=>!s.pinned.includes(k))
 const wall=swissTime(now),day=wall.slice(0,10)
 if(s.smart){
  const hour=Number(wall.slice(11,13)),month=Number(day.slice(5,7))
  const weekend=[0,6].includes(new Date(day).getUTCDay())
  const preferred=rest.filter(k=>{
   switch(k){
    case 'departures':return !weekend&&hour>=6&&hour<9
    case 'snow':case 'ski':case 'avalanche':return month>=11||month<=4
    case 'water':return month>=5&&month<=9
    case 'countdown':return dayIndex(s.eventDate)-dayIndex(day)<=30
    default:return true
   }
  })
  if(fixed.length+preferred.length>=widgetLimit)rest=preferred
  else{
   fixed.push(...preferred)
   rest=rest.filter(k=>!fixed.includes(k))
  }
 }
 const room=widgetLimit-fixed.length
 if(!s.smart||rest.length<=room||!room)fixed.push(...rest.slice(0,room))
 else{
  const priority:Widget[]=['avalanche','departures','countdown']
  const first=priority.filter(k=>rest.includes(k))
  fixed.push(...[...first,...rest.filter(k=>!first.includes(k))].slice(0,room-1))
  const rotating=rest.filter(k=>!fixed.includes(k))
  fixed.push(rotating[dayIndex(day)%rotating.length])
 }
 return available.filter(k=>fixed.includes(k))
}
