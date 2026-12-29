import {climateFreshMs,roomClimate,validClimate,type Climate,type Outdoor,type Reading} from '../lib/climate.ts'
import type {Person,Settings} from '../lib/model.ts'

// Only a real display request may attach a continuation of a confirmed full-screen tip.
export type Room={me:Person;indoor:Reading|null;sport?:string;followUp?:(advice:Climate['advice'])=>Climate['followUp']}

// Bad or missing sensor words must never prevent a delivery or replace the last good pair.
export function readRoom(headers:Headers){
 const t=headers.get('X-Temperature'),h=headers.get('X-Humidity'),age=headers.get('X-Climate-Age')??'0'
 if(!t||!h||!/^-?\d{1,2}(\.\d)?$/.test(t)||!/^\d{1,3}(\.\d)?$/.test(h)||!/^\d{1,3}$/.test(age)||Number(age)>=300)return
 const temperature=Number(t),humidity=Number(h)
 if(validClimate(temperature,humidity))return {temperature,humidity,age:Number(age)}
}

export function needsWeather(s:Settings,now:number,reading?:Reading|null){
 return s.climateCoach&&!!reading&&reading.at<=now&&now-reading.at<=climateFreshMs
}

// Just the last decision and the panel snapshot for each of the two devices. Previews are read-only.
type Memory={place:string;time:number;last?:Climate;panel?:Climate}
const memory=new Map<Person,Memory>()
export function climateFor({me,indoor,followUp}:Room,s:Settings,now:number,outdoor:Outdoor|undefined,mode:'state'|'panel'|'preview'){
 const place=s.climateCoach?s.latitude+','+s.longitude:'off'
 const prior=memory.get(me)
 const record:Memory=prior?.place===place?prior:{place,time:now}
 const c=roomClimate(indoor,outdoor,now,s.climateCoach,record.last)
 if(!c||mode==='preview')return c
 // The app can read the same sensor sample before the panel's weather request finishes.
 // It must neither cancel a valid hint nor prevent an all-clear from retiring it.
 const hint=mode==='panel'?followUp?.(c.advice):undefined
 const result=hint?{...c,followUp:hint}:c
 if(prior&&(prior.time>now||c.at<(prior.last?.at??0)))return result
 record.time=now
 if(c.advice)record.last=c
 memory.set(me,record)
 if(mode==='state')return c
 // Live polls can bring a new tenth of a degree every five minutes. Save panel cycles
 // for significant changes, a different recommendation, or a half-hour update.
 const p=record.panel
 if(p&&p.followUp===hint&&!c.stale&&!p.stale&&c.at>=p.at&&now-p.at<1800000&&
    Math.abs(c.temperature*10-p.temperature*10)<10&&Math.abs(c.humidity*10-p.humidity*10)<50&&
    (!p.advice||now-p.advice.outdoor.at<=climateFreshMs)&&c.advice?.text===p.advice?.text&&
    c.advice?.urgent===p.advice?.urgent&&c.advice?.rain===p.advice?.rain)return p
 record.panel=result
 return result
}
