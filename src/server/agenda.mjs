import ICAL from 'ical.js'
import {parentPort,workerData} from 'node:worker_threads'

const ch=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const stamp=ms=>ch.format(ms).replace(' ','T')
const local=t=>t.isDate?t.toString()+'T00:00':t.zone.tzid==='floating'?t.toString().slice(0,16):stamp(t.toUnixTime()*1000)
const cancelled=e=>e.component.getFirstPropertyValue('status')?.toUpperCase()==='CANCELLED'
const hidden=e=>['PRIVATE','CONFIDENTIAL'].includes(e.component.getFirstPropertyValue('class')?.toUpperCase())
// UTC events can cross the repeated 02:00 hour. Keep their instants, also while cached.
function instant(t,wall){
 if(!t.isDate&&t.zone.tzid!=='floating')return Math.floor(t.toUnixTime()/60)*60000
 const summer=Date.parse(wall+':00Z')-7200000
 return stamp(summer)===wall?summer:summer+3600000
}
export function agenda(text,now,busy){
 const root=new ICAL.Component(ICAL.parse(text))
 if(root.name!=='vcalendar')throw new Error('Kein Kalender')
 const point=Math.floor(now/60000)*60000,today=stamp(now).slice(0,10)
 const offset=days=>new Date(Date.parse(today+'T00:00Z')+days*86400000).toISOString().slice(0,10)
 const tomorrow=offset(1)
 const events=root.getAllSubcomponents('vevent').map(c=>new ICAL.Event(c,{exceptions:[]}))
 const privateSeries=new Set(events.filter(e=>!e.isRecurrenceException()&&hidden(e)).map(e=>e.uid))
 const changes=new Map()
 for(const event of events)if(event.isRecurrenceException()){
  if(!changes.has(event.uid))changes.set(event.uid,[])
  changes.get(event.uid).push(event)
 }
 const results=new Map()
 function visit(item,from,to){
  if(cancelled(item)||!from||!to)return
  const start=local(from),finish=local(to)
  const at=instant(from,start),until=Math.max(at+60000,instant(to,finish))
  if(until<=point)return
  const day=at<point?today:start.slice(0,10)
  const time=from.isDate?'Ganztags':at<point?'Jetzt':start.slice(11)
  const title=busy||hidden(item)||privateSeries.has(item.uid)?'Belegt':(item.summary||'').replace(/\s+/g,' ').trim().slice(0,180)||'Termin'
  const weekday=['So','Mo','Di','Mi','Do','Fr','Sa'][new Date(day).getUTCDay()]
  const date=day===today?'Heute':day===tomorrow?'Morgen':weekday+' '+day.slice(8)+'.'+day.slice(5,7)+'.'+(day.slice(0,4)!==today.slice(0,4)?day.slice(2,4):'')
  results.set(item.uid+'_'+at,{start,finish,at,until,time,day:date,title})
 }
 for(const event of events){
  if(cancelled(event)||!event.startDate)continue
  if(event.isRecurrenceException()||!event.isRecurring()){
    visit(event,event.startDate,event.endDate)
    continue
  }
  for(const override of changes.get(event.uid)||[])event.relateException(override)
  // Bound infinite series by occurrences, never by the distance to the next event.
  const it=event.iterator(),before=results.size
  for(let n=0;n<20000&&results.size-before<32;n++){
   const date=it.next()
   if(!date)break
   const {item,startDate,endDate}=event.getOccurrenceDetails(date)
   visit(item,startDate,endDate)
  }
 }
 return [...results.values()].sort((a,b)=>a.at-b.at).slice(0,512)
}
if(parentPort&&typeof workerData?.calendar==='string')parentPort.postMessage(agenda(workerData.calendar,workerData.now,workerData.busy))
