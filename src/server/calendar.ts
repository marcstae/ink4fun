import {Worker} from 'node:worker_threads'
import path from 'node:path'
import {check} from './security.ts'

export function calendarLink(input:unknown){
 if(input==='')return ''
 check(typeof input==='string'&&input.length<=1800)
 const link=input.trim().replace(/^webcal:\/\//,'https://')
 const apple=/^https:\/\/(?:p\d{1,3}-)?caldav\.icloud\.com\/published\/2\/[a-zA-Z0-9._~=-]{16,1700}$/.test(link)
 const google=/^https:\/\/calendar\.google\.com\/calendar\/ical\/(?:[\w.+@~-]|%40|%2[Bb]|%23|%2[Ee]|%5[Ff]){3,500}\/(?:public|private-[a-zA-Z0-9_-]{16,256})\/basic\.ics$/.test(link)
 check((apple||google)&&!/[\r\n]/.test(link),'Bitte einen iCloud-Link oder die iCal-Adresse von Google Kalender einfügen.')
 return link
}
export type Slot={title:string;day:string;time:string;start:string;finish:string;at:number;until:number}
export function readAgenda(calendar:string,now:number,busy:boolean){
 // Arbitrary recurrence rules must not hold up delivery. Terminate slow imports off the main thread.
 return new Promise<Slot[]>((resolve,reject)=>{
  const worker=new Worker(path.resolve('src/server/agenda.mjs'),{workerData:{calendar,now,busy},resourceLimits:{maxOldGenerationSizeMb:96}})
  const timer=setTimeout(()=>{void worker.terminate();reject(new Error('Kalender zu komplex'))},2200)
  worker.once('message',resolve)
  worker.once('error',()=>reject(new Error('Kalender ungültig')))
  worker.once('exit',code=>{clearTimeout(timer);if(code)reject(new Error('Kalender gestoppt'))})
 })
}
