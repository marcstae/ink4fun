import ICAL from 'ical.js'
import {parentPort,workerData} from 'node:worker_threads'

const ch=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const stamp=ms=>ch.format(ms).replace(' ','T')
const local=t=>t.isDate?t.toString()+'T00:00':t.zone.tzid==='floating'?t.toString().slice(0,16):stamp(t.toUnixTime()*1000)
const cancelled=e=>e.component.getFirstPropertyValue('status')==='CANCELLED'
export function agenda(text,now,busy){
 const root=new ICAL.Component(ICAL.parse(text))
 if(root.name!=='vcalendar')throw new Error('Kein Kalender')
 const point=stamp(now),today=point.slice(0,10)
 const offset=days=>new Date(Date.parse(today+'T00:00Z')+days*86400000).toISOString().slice(0,10)
 const tomorrow=offset(1)
 const events=root.getAllSubcomponents('vevent').map(c=>new ICAL.Event(c,{exceptions:[]}))
 const changes=new Map()
 for(const event of events)if(event.isRecurrenceException()){
  if(!changes.has(event.uid))changes.set(event.uid,[])
  changes.get(event.uid).push(event)
 }
 const results=new Map()
 function visit(item,from,to){
  if(cancelled(item)||!from||!to)return
  const start=local(from),finish=local(to)
  if(finish===start?start<point:finish<=point)return
  const day=start<point?today:start.slice(0,10)
  const time=from.isDate?'Ganztags':start<point?'Jetzt':start.slice(11)
  const secret=['PRIVATE','CONFIDENTIAL'].includes(item.component.getFirstPropertyValue('class'))
  const subject=(item.summary||'Termin').replace(/\s+/g,' ').trim().slice(0,180)
  const title=busy||secret?'Belegt':subject
  const collection=secret?undefined:subject.match(/\b(Kehricht(?:abfuhr)?|Hauskehricht|Abfallsammlung|Grün(?:gut|abfuhr|abfall)|Sperrgut|Altpapier|Papier(?:abfuhr|sammlung)|Karton(?:sammlung|abfuhr)?|Bioabfall|Metallsammlung|Altglassammlung|Altkleidersammlung)\b/i)?.[0]
  const weekday=['So','Mo','Di','Mi','Do','Fr','Sa'][new Date(day).getUTCDay()]
  const date=day===today?'Heute':day===tomorrow?'Morgen':weekday+' '+day.slice(8)+'.'+day.slice(5,7)+'.'+(day.slice(0,4)!==today.slice(0,4)?day.slice(2,4):'')
  results.set(item.uid+'_'+start,{start,finish,time,day:date,title,...(collection?{collection}:{})})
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
 return [...results.values()].sort((a,b)=>a.start.localeCompare(b.start)).slice(0,512)
}
if(parentPort&&workerData?.calendar)parentPort.postMessage(agenda(workerData.calendar,workerData.now,workerData.busy))
