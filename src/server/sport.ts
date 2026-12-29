import {sportFor,validDay,type Person,type Settings} from '../lib/model.ts'
import {cached,clearSport,readBytes} from './feed.ts'
import {check,lockCalendar,Problem,rpc,sha,unlockCalendar} from './security.ts'
import {corosData} from './coros.ts'

export type Activity={date:string;sport:string;distance?:number;duration?:number;ascent?:number;pulse?:number}
export type Daily={date:string;steps?:number;sleep?:number;resting?:number;battery?:number}
export type Sport={activity?:Activity;daily?:Daily}
export type Mode=Settings['sportMode']
const garmin='https://personal.connectapi.garmin.com'
const disciplines:Record<string,string>={
 running:'Laufen',trail_running:'Trailrunning',walking:'Gehen',hiking:'Wandern',cycling:'Radfahren',mountain_biking:'Mountainbike',
 road_biking:'Rennrad',indoor_cycling:'Indoor-Rad',swimming:'Schwimmen',lap_swimming:'Schwimmen',fitness_equipment:'Fitness',
 strength_training:'Krafttraining',resort_skiing:'Skifahren',backcountry_skiing:'Skitour',cross_country_skiing:'Langlauf',yoga:'Yoga'
}
function accessKey(key:string,renew=false){
 return cached('garmin:token:'+sha(key),Date.now(),23*60,23*60,async()=>{
  const response=await fetch(garmin+'/personalapitoken-service/personal-api/personal-api-key/token',{
   method:'POST',headers:{Authorization:'ApiKey '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)})
  const token=(await readBytes(response,16384)).toString().trim()
  check(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
  return token
 },renew?'refresh':true)
}
export async function setSport(session:string,who:Person,key:unknown){
 const provider=sportFor(who)
 check(typeof key==='string'&&(!key||provider==='garmin'&&/^[!-~]{8,2048}$/.test(key)&&!key.includes('://')),'Bitte den persönlichen Garmin-Schlüssel prüfen.')
 clearSport(provider)
 if(key&&!await accessKey(key,true))throw new Problem(400,'Garmin konnte den Schlüssel nicht bestätigen. Bitte den Schlüssel prüfen oder später erneut versuchen.')
 await rpc('sport',{session,sport:lockCalendar(key,provider+':'+who)})
}
function metric(value:unknown,max:number,min=0){
 if(typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max)return Math.round(value)
}
async function garminData(key:string,day:string,mode:Mode):Promise<Sport>{
 const token=await accessKey(key)
 if(!token)return {}
 async function get(path:string){
  const response=await fetch(garmin+path,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)})
  return JSON.parse((await readBytes(response,500000)).toString())
 }
 const [list,d]=await Promise.all([
  mode!=='daily'&&get('/activitylist-service/activities/search/activities?start=0&limit=1').catch(()=>null),
  mode!=='activity'&&get('/usersummary-service/usersummary/daily?calendarDate='+day).catch(()=>null)
 ])
 const a=Array.isArray(list)?list[0]:null
 const type=a?.activityType?.typeKey
 const sport=typeof type==='string'?(Object.hasOwn(disciplines,type)?disciplines[type]:type.replaceAll('_',' ')):''
 return {
  activity:typeof a?.startTimeLocal==='string'?{date:a.startTimeLocal.slice(0,10),sport:sport||'Training',distance:a.distance,duration:a.duration,ascent:a.elevationGain,pulse:a.averageHR}:undefined,
  daily:d&&{date:d.calendarDate,steps:d.totalSteps,sleep:d.sleepingSeconds,resting:d.restingHeartRate,battery:d.bodyBatteryMostRecentValue}
 }
}
export async function sportData(who:Person,encrypted:string,mode:Mode,day:string){
 const provider=sportFor(who)
 const secret=unlockCalendar(encrypted,provider+':'+who)
 const {activity:a,daily:d}=provider==='garmin'?await garminData(secret,day,mode):await corosData(secret,encrypted,day,mode)
 let activity:Activity|undefined,daily:Daily|undefined
 if(a&&validDay(a.date)&&a.date<=day&&typeof a.sport==='string'){
  const duration=metric(a.duration,31*86400,1),distance=metric(a.distance,10000000,1)
  const sport=a.sport.trim().slice(0,42)
  if(sport&&(duration||distance))activity={date:a.date,sport:sport[0].toUpperCase()+sport.slice(1),duration,distance,
   ascent:metric(a.ascent,100000),pulse:metric(a.pulse,250,25)}
 }
 if(d&&d.date===day){
  const steps=metric(d.steps,300000),sleep=metric(d.sleep,86400,60),resting=metric(d.resting,240,20),battery=metric(d.battery,100)
  if(steps!=null||sleep||resting||battery!=null)daily={date:day,steps,sleep,resting,battery}
 }
 if(!activity&&!daily)return
 if(mode==='auto')return activity&&(!daily||activity.date===day)?{activity}:{daily}
 return {activity,daily}
}
