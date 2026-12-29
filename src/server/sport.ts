import {sportFor,swissTime,validDay,type Person,type Settings} from '../lib/model.ts'
import {cached,clearSport,readBytes,rejected} from './feed.ts'
import {check,lockCalendar,Problem,rpc,sha,unlockCalendar} from './security.ts'
import {corosData} from './coros.ts'

export type Activity={date:string;sport:string;distance?:number;duration?:number;ascent?:number;pulse?:number}
export type Daily={date:string;steps?:number;sleep?:number;resting?:number;battery?:number}
export type Sport={activity?:Activity;daily?:Daily}
export type Mode=Settings['sportMode']
const garmin='https://personal.connectapi.garmin.com'
const disciplines:Record<string,string>={
 running:'Laufen',street_running:'Laufen',track_running:'Bahnlauf',treadmill_running:'Laufband',indoor_running:'Laufband',virtual_run:'Laufband',
 trail_running:'Trailrunning',walking:'Gehen',casual_walking:'Gehen',speed_walking:'Walking',hiking:'Wandern',mountaineering:'Bergsteigen',
 cycling:'Radfahren',mountain_biking:'Mountainbike',road_biking:'Rennrad',gravel_cycling:'Gravelbike',indoor_cycling:'Indoor-Rad',virtual_ride:'Indoor-Rad',
 e_bike_fitness:'E-Bike',e_bike_mountain:'E-Bike',swimming:'Schwimmen',lap_swimming:'Schwimmen',open_water_swimming:'Freiwasser',
 fitness_equipment:'Fitness',strength_training:'Krafttraining',indoor_cardio:'Cardio',hiit:'HIIT',elliptical:'Crosstrainer',stair_climbing:'Treppensteigen',
 yoga:'Yoga',pilates:'Pilates',rowing:'Rudern',indoor_rowing:'Rudern',kayaking:'Kajak',stand_up_paddleboarding:'SUP',
 resort_skiing:'Skifahren',resort_skiing_snowboarding:'Skifahren',backcountry_skiing:'Skitour',backcountry_skiing_snowboarding:'Skitour',
 cross_country_skiing:'Langlauf',skate_skiing:'Langlauf',snow_shoe:'Schneeschuhe',ice_skating:'Eislaufen',
 rock_climbing:'Klettern',indoor_climbing:'Klettern',bouldering:'Bouldern',tennis:'Tennis',soccer:'Fussball',volleyball:'Volleyball',multi_sport:'Multisport',
 // COROS
 run:'Laufen',track_run:'Bahnlauf',indoor_run:'Laufband',trail_run:'Trailrunning',walk:'Gehen',hike:'Wandern',mtn_climb:'Bergsteigen',
 bike:'Radfahren',road_bike:'Rennrad',mountain_bike:'Mountainbike',gravel_bike:'Gravelbike',indoor_bike:'Indoor-Rad',e_bike:'E-Bike',
 swim:'Schwimmen',pool_swim:'Schwimmen',open_water:'Freiwasser',strength:'Krafttraining',gym_cardio:'Cardio',gps_cardio:'Cardio',
 ski:'Skifahren',snowboard:'Snowboard',ski_touring:'Skitour',xc_ski:'Langlauf',climb:'Klettern',triathlon:'Triathlon'
}
function discipline(name:string){
 const key=name.trim().toLowerCase().replace(/_(ws|v2)$/,'').replace(/[^a-z]+/g,'_')
 return Object.hasOwn(disciplines,key)?disciplines[key]:'Training'
}
function accessKey(key:string,renew=false){
 return cached('garmin:token:'+sha(key),Date.now(),23*60,23*60,async()=>{
  const response=await fetch(garmin+'/personalapitoken-service/personal-api/personal-api-key/token',{
   method:'POST',headers:{Authorization:'ApiKey '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000)})
  if(response.status===401||response.status===403)rejected.add('garmin')
  const token=(await readBytes(response,16384)).toString().trim()
  check(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
  rejected.delete('garmin')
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
async function garminData(key:string,day:string,mode:Mode,now:number):Promise<Sport>{
 async function request(path:string,renew=false){
  const token=await accessKey(key,renew)
  if(!token)throw new Problem(rejected.has('garmin')?401:503,'Garmin')
  return fetch(garmin+path,{headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)})
 }
 async function get(path:string){
  try{
   let response=await request(path)
   // Garmin can withdraw a token long before our copy expires.
   if(response.status===401){await response.body?.cancel();response=await request(path,true)}
   return JSON.parse((await readBytes(response,500000)).toString())
  }catch(e){
   // A refused key is an answer. Only outages are worth a retry every minute.
   if(e instanceof Problem&&e.status===401)return null
   throw e
  }
 }
 const id=':'+day+':'+sha(key)
 // Both parts fail independently. Each keeps its last answer through a short outage.
 const [list,d]=await Promise.all([
  mode!=='daily'&&cached('garmin:activity'+id,now,15,120,()=>get('/activitylist-service/activities/search/activities?start=0&limit=1')),
  mode!=='activity'&&cached('garmin:daily'+id,now,15,120,()=>get('/usersummary-service/usersummary/daily?calendarDate='+day))
 ])
 const a=Array.isArray(list)?list[0]:null
 return {
  activity:typeof a?.startTimeLocal==='string'?{date:a.startTimeLocal.slice(0,10),sport:String(a.activityType?.typeKey),distance:a.distance,duration:a.duration,ascent:a.elevationGain,pulse:a.averageHR}:undefined,
  daily:d&&{date:d.calendarDate,steps:d.totalSteps,sleep:d.sleepingSeconds,resting:d.restingHeartRate,battery:d.bodyBatteryMostRecentValue}
 }
}
export async function sportData(who:Person,encrypted:string,mode:Mode,now:number){
 const provider=sportFor(who),day=swissTime(now).slice(0,10)
 const secret=unlockCalendar(encrypted,provider+':'+who)
 const {activity:a,daily:d}=provider==='garmin'?await garminData(secret,day,mode,now):await corosData(secret,encrypted,day,mode,now)
 let activity:Activity|undefined,daily:Daily|undefined
 if(a&&validDay(a.date)&&a.date<=day&&typeof a.sport==='string'){
  const duration=metric(a.duration,31*86400,1),distance=metric(a.distance,10000000,1)
  if(duration||distance)activity={date:a.date,sport:discipline(a.sport),duration,distance,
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
