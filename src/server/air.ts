import {swissTime,type Person,type Settings} from '../lib/model.ts'
import {validClimate,type Advice,type Climate,type Reading} from '../lib/climate.ts'
import {climateFor,type Room} from './room.ts'
import {forecast} from './sources.ts'
import {airScreen} from './air-screen.ts'
import {sha} from './security.ts'

const minute=60000
export const airSeconds=15*60
type Status={phase:number;id:string;shown:number;time:number;next:number;ack:string;hash:string}
type Tip=Advice&{kind:NonNullable<Climate['followUp']>}
type Overlay={
 id:string;hash:string;at:number;tip:string;config:string;kind:Tip['kind']
 confirmed?:boolean;ended?:number;latest?:number
}
// One short history per frame, in RAM only. Never sample from browser requests or previews.
const history=new Map<Person,Reading[]>()
const alerts=new Map<Person,Overlay>()
export function airReceipt(me:Person,hash:string){
 const alert=alerts.get(me)
 if(alert?.hash===hash&&!alert.ended)return {base:alert.id,started:alert.at}
}
export function airConfirmed(me:Person,hash:string){
 const alert=alerts.get(me)
 if(alert?.hash===hash&&!alert.ended)alert.confirmed=true
}
export function cardConfirmed(me:Person,id?:string){
 const alert=alerts.get(me)
 if(!alert?.ended||alert.id!==id)alerts.delete(me)
}
export function airRemaining(me:Person,now:number){
 const alert=alerts.get(me)
 return alert&&!alert.ended&&now>=alert.at?Math.max(0,airSeconds-Math.floor((now-alert.at)/1000)):0
}

function recent(indoor:Reading|null,now:number):indoor is Reading{
 return !!indoor&&validClimate(indoor.temperature,indoor.humidity)&&Number.isSafeInteger(indoor.at)&&
  indoor.at>0&&indoor.at<=now&&now-indoor.at<=6*minute
}
function active(a:Advice|null|undefined,now:number):a is Tip{
 return !!a&&a.kind!=='none'&&!a.tail&&now-a.outdoor.at<=45*minute
}

// Called only when returning to a card. The next real sensor sample may still be
// pending if the user dismissed the tip before the five-minute sampling interval.
export function roomAfterAir(room:Room,s:Settings,row:Status):Room{
 const {me,indoor}=room,{time:now}=row,alert=alerts.get(me)
 if(!alert||now<(alert.latest??alert.at))return room
 if(!alert.confirmed||row.phase!==4||row.id!==alert.id||!s.climateCoach||!s.climate||s.layout==='full'||
    now-alert.at>=180*minute||!recent(indoor,now)||alert.config!==sha(JSON.stringify(s))){
  alerts.delete(me)
  return room
 }
 const ended=alert.ended??=Math.min(now,alert.at+airSeconds*1000)
 alert.latest=now
 // Evaluate against the live weather and room values before panel smoothing.
 return {...room,followUp:advice=>{
  if(alerts.get(me)!==alert||alert.latest!==now)return
  if(!active(advice,now)||advice.kind!==alert.kind){
   alerts.delete(me)
   return
  }
  if(indoor.at>=ended&&indoor.at>alert.at)return alert.kind
 }}
}

export async function airFrame({me,indoor}:Room,s:Settings,row:Status,request:string,visible:string){
 const {id,time:now,next,ack,shown}=row
 if(!s.climateCoach||row.phase!==4){
  history.delete(me);alerts.delete(me)
  return
 }
 if(!recent(indoor,now))return
 const points=(history.get(me)??[]).filter(p=>p.at>=now-720*minute&&p.at<=indoor.at)
 if(!points.length||indoor.at-points.at(-1)!.at>=4*minute)points.push(indoor)
 history.set(me,points)
 if(!request||!visible||row.hash!==visible)return
 const holding=request===id&&ack==='air'
 if(!holding&&(request!=='ready'||ack!==id))return
 const clock=swissTime(now).slice(11)
 if(clock<'07:00'||clock>=(holding?'23:00':'22:45'))return
 if(id==='white'||!(shown>0&&now-shown>=30*minute))return
 if(next&&next-now<=(holding?4:20)*minute)return
 const previous=alerts.get(me)
 if(holding&&(!previous||previous.id!==id||previous.hash!==visible||!airRemaining(me,now)||previous.config!==sha(JSON.stringify(s))))return
 // Use the current sensor pair, never the half-hour snapshot used to reduce widget refreshes.
 const weather=await forecast(s,now,true)
 const c=climateFor({me,indoor},s,now,weather?.outdoor,'state')
 const a=c?.advice
 if(!c||!active(a,now))return
 const tip=[s.latitude,s.longitude,a.text,a.urgent,a.rain].join('/')
 if(holding)return previous?.tip===tip?'hold':undefined
 const page=await airScreen(c,a,points,weather?.hours,now)
 alerts.set(me,{id,hash:sha(page),at:now,tip,config:sha(JSON.stringify(s)),kind:a.kind})
 return page
}
