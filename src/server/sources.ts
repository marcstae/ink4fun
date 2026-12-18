import {cached,load,plain} from './feed.ts'
export {clearCalendars} from './feed.ts'
import {swissTime,type Place,type Settings,type SnowStation,type Station} from '../lib/model.ts'
import {check,sha,unlockCalendar} from './security.ts'
import {calendarLink,readAgenda,type Slot} from './calendar.ts'
import {swissGrid,astronomy,historical,type DayImage} from './daily.ts'
import {tripFor} from './trips.ts'
import {fuelAt} from './fuel.ts'
import {votesAt,type VoteInfo} from './votes.ts'
import {avalancheAt,waterAt,skiAt} from './regions.ts'
import {warningsAt} from './warnings.ts'
import {eligibleWidgets,todayOrder} from '../lib/visibility.ts'
import {peaks} from './peaks.ts'

type Forecast={date:string;code:number;min:number;max:number;rain:number}
export type Weather={degrees:number;feels:number;wind:number;state:string;code:number;night:boolean;days:Forecast[];time:string}
export type Headline={title:string;link:string;date:number}
type Departure={time:number;delay:number;line:string;to:string;platform:string}
type Board={at:number;rows:Departure[]}
export type Fields={weather?:Weather;news?:Headline;peak?:ReturnType<typeof peakFor>;agenda?:Slot[];departures?:Board;snow?:ReturnType<typeof snowFrom>
 apod?:DayImage;air?:DayImage;trip?:ReturnType<typeof tripFor>;votes?:VoteInfo;fuel?:Awaited<ReturnType<typeof fuelAt>>
 avalanche?:Awaited<ReturnType<typeof avalancheAt>>;ski?:Awaited<ReturnType<typeof skiAt>>;water?:Awaited<ReturnType<typeof waterAt>>
 warnings?:Awaited<ReturnType<typeof warningsAt>>;waste?:Slot[]}

export function newsFrom(xml:string,now:number):Headline {
 for(const item of xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi)||[]){
  const title=plain(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]||'')
  const link=plain(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1]||'')
  const date=Date.parse(item.match(/<pubDate>(.*?)<\/pubDate>/i)?.[1]||'')
  if(title&&link.startsWith('https://www.srf.ch/')&&date<=now+300000&&date>now-3*86400000)return {title,link,date}
 }
 throw new Error('Keine aktuelle Meldung')
}
const newsFor=async(now:number)=>newsFrom(await load('https://www.srf.ch/news/bnf/rss/1890'),now)
type ForecastData={
 current:{time:string;temperature_2m:number;apparent_temperature:number;weather_code:number;wind_speed_10m:number;is_day:number}
 daily:{time:string[];weather_code:number[];temperature_2m_max:number[];temperature_2m_min:number[];precipitation_probability_max:number[]}
}
export function weatherFrom({current,daily}:ForecastData):Weather{
 const {temperature_2m,weather_code:code,apparent_temperature,wind_speed_10m,is_day}=current
 check([temperature_2m,code,apparent_temperature,wind_speed_10m,is_day].every(Number.isFinite)&&typeof current.time==='string')
 const days=daily.time.slice(0,4).map((date,i)=>{
  const min=daily.temperature_2m_min[i],max=daily.temperature_2m_max[i],rain=daily.precipitation_probability_max[i],code=daily.weather_code[i]
  check(/^\d{4}-\d\d-\d\d$/.test(date)&&[min,max,rain,code].every(Number.isFinite))
  return {date,code,min:Math.round(min),max:Math.round(max),rain:Math.round(rain)}
 })
 check(days.length===4)
 const state=code===0?(is_day?'Sonnig':'Klar'):code===1?'Heiter':code===2?'Wolkig':code===3?'Bedeckt':code<=48?'Nebel':code<=57?'Nieselregen':code<=67?'Regen':code<=77?'Schnee':code<=82?'Schauer':code<95?'Schnee':'Gewitter'
 return {state,code,night:!is_day,degrees:Math.round(temperature_2m),feels:Math.round(apparent_temperature),wind:Math.round(wind_speed_10m),time:current.time.slice(11,16),days}
}
export async function weatherAt(s:Settings){
 const query=new URLSearchParams({latitude:s.latitude.toFixed(3),longitude:s.longitude.toFixed(3),timezone:'Europe/Zurich',forecast_days:'4',
  current:'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m',daily:'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code'})
 return weatherFrom(JSON.parse(await load('https://api.open-meteo.com/v1/forecast?'+query)))
}
export async function places(value:unknown):Promise<Place[]>{
 check(typeof value==='string'&&value.trim().length>=2&&value.length<=60)
 const params=new URLSearchParams({name:value.trim(),language:'de',count:'10'})
 const {results=[]}=JSON.parse(await load('https://geocoding-api.open-meteo.com/v1/search?'+params))
 const matches:Place[]=[]
 for(const r of results){
  if(!Number.isFinite(r.latitude)||!Number.isFinite(r.longitude)||typeof r.name!=='string')continue
  const location=r.name.slice(0,60)
  const region=[r.admin1?.replace(/^Kanton /,''),r.country_code==='CH'?'':r.country_code].filter(Boolean).join(' · ').slice(0,90)
  if(matches.some(m=>m.location===location&&m.region===region))continue
  matches.push({location,latitude:r.latitude,longitude:r.longitude,region})
 }
 return matches
}
const imis='https://measurement-api.slf.ch/public/api/imis/'
type Gauge={code:string;type:string;label:string;canton_code:string;lat:number;lon:number;elevation:number}
let gauges:Gauge[]=[],expires=0
async function directory(){
 if(expires<Date.now()){
  try{
   const raw:Gauge[]=JSON.parse(await load(imis+'stations'))
   const next=raw.filter(g=>['SNOW_FLAT','SNOW_SLOPE'].includes(g.type)&&/^[A-Z0-9]{3,8}$/.test(g.code)&&
    typeof g.label==='string'&&g.label.length<=80&&/^[A-Z]{2}$/.test(g.canton_code)&&[g.lat,g.lon,g.elevation].every(Number.isFinite))
   check(next.length>0)
   gauges=next;expires=Date.now()+86400000
  }catch(e){if(!gauges.length)throw e;expires=Date.now()+300000}
 }
 return gauges
}
export async function snowStations(value:unknown):Promise<(SnowStation&{km?:number})[]>{
 check(typeof value==='string'&&value.trim().length>=2&&value.length<=60)
 const normal=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
 const q=normal(value.trim())
 const all=await directory()
 const direct=all.filter(g=>normal(g.label).includes(q)||g.code.toLowerCase()===q||g.canton_code.toLowerCase()===q)
 const exact=direct.some(g=>g.code.toLowerCase()===q||normal(g.label)===q||g.canton_code.toLowerCase()===q)
 const towns=exact?[]:await places(value).catch(()=>[])
 const town=towns.find(p=>p.latitude>=45.7&&p.latitude<=47.87&&p.longitude>=5.9&&p.longitude<=10.6&&!p.region.includes(' · '))
 const distance=(g:Gauge)=>town?Math.hypot((town.latitude-g.lat)*111,(town.longitude-g.lon)*76):Infinity
 const nearby=all.filter(g=>!direct.includes(g)&&distance(g)<=65).sort((a,b)=>distance(a)-distance(b))
 return [...direct,...nearby].slice(0,10).map(g=>({
  snowId:g.code,snowStation:[g.label,g.canton_code,g.elevation+' m'].filter(Boolean).join(' · '),
  ...(nearby.includes(g)?{km:Math.round(distance(g))}:{})
 }))
}
type Reading={station_code:string;measure_date:string;HS:number|null}
export function snowFrom(g:Gauge,readings:Reading[],now:number){
 const samples=readings.filter(p=>p.station_code===g.code&&typeof p.HS==='number'&&p.HS>=0&&p.HS<2000)
  .map(p=>({time:Date.parse(p.measure_date),cm:Math.round(p.HS!)})).filter(p=>p.time<=now)
  .sort((a,b)=>b.time-a.time)
 const latest=samples[0]
 check(latest&&now-latest.time<=3*3600000)
 const yesterday=samples.find(p=>p.time===latest.time-86400000)
 return {name:g.label,canton:g.canton_code,elevation:g.elevation,...latest,change:yesterday?latest.cm-yesterday.cm:null}
}
async function snowAt(code:string,now:number){
 const g=(await directory()).find(s=>s.code===code)
 check(g)
 return snowFrom(g,JSON.parse(await load(imis+'station/'+g.code+'/measurements?period_in_days=3')),now)
}
const transport='https://transport.opendata.ch/v1/'
export async function stations(value:unknown):Promise<Station[]>{
 check(typeof value==='string'&&value.trim().length>=2&&value.length<=60)
 const params=new URLSearchParams({query:value.trim(),type:'station'})
 const {stations=[]}=JSON.parse(await load(transport+'locations?'+params))
 const results:Station[]=[]
 for(const {id,name} of stations){
  if(/^\d{6,9}$/.test(id)&&typeof name==='string'&&name.trim()&&!results.some(s=>s.stationId===String(id)))
   results.push({station:name.slice(0,100),stationId:String(id)})
 }
 return results.slice(0,10)
}
type Journey={
 category:string;number:string;to:string;cancelled?:boolean
 stop:{departureTimestamp:number;delay:number|null;platform:string|null;cancelled?:boolean;prognosis?:{departure?:string;platform?:string}}
}
export function boardFrom(data:{stationboard:Journey[]},now:number):Board{
 check(Array.isArray(data.stationboard))
 const rows:Departure[]=[]
 for(const {category,number,to,stop,cancelled} of data.stationboard){
  if(cancelled||!stop||stop.cancelled||!Number.isFinite(stop.departureTimestamp)||typeof to!=='string'||!to)continue
  const planned=stop.departureTimestamp*1000,expected=Date.parse(stop.prognosis?.departure||'')
  const delay=Number.isFinite(expected)?Math.round((expected-planned)/60000):stop.delay||0
  if(!Number.isFinite(delay)||planned+delay*60000<now||planned>now+36*3600000)continue
  const line=((category==='B'?'':category||'')+(number||'')).trim()
  const platform=String(stop.prognosis?.platform||stop.platform||'').slice(0,8)
  rows.push({time:planned,delay,line:line||category||'ÖV',to:to.trim().slice(0,100),platform})
 }
 return {at:now,rows:rows.sort((a,b)=>a.time-b.time)}
}
export async function boardAt(id:string,now:number){
 check(/^\d{6,9}$/.test(id))
 return boardFrom(JSON.parse(await load(transport+'stationboard?id='+id+'&limit=12',1500000)),now)
}

export function peakFor(day:string,s:Settings){
 const [title,height,canton,e,n]=peaks[Math.floor(Date.parse(day)/86400000)%peaks.length]
 const {east,north}=swissGrid(s)
 const km=Math.round(Math.hypot(e-east,n-north)/1000)
 const direction=['N','NO','O','SO','S','SW','W','NW'][(Math.round(4*Math.atan2(e-east,n-north)/Math.PI)+8)%8]
 const link='https://map.geo.admin.ch/#/map?lang=de&center='+e+','+n+'&z=9&crosshair=circle'
 return {title,height,canton,e,n,link,km:km<450?km:null,direction}
}

export async function sources(s:Settings,encrypted:string,now:number,preview=false):Promise<Fields>{
 const wall=swissTime(now),day=wall.slice(0,10)
 const fields:Fields={},jobs:Promise<void>[]=[]
 function add<K extends keyof Fields>(field:K,key:string,minutes:number,keep:number,fn:()=>Promise<Fields[K]>){
  jobs.push(cached(field+':'+key,now,minutes,keep,fn,preview).then(value=>{if(value!==undefined)fields[field]=value}))
 }
 if(s.weather||s.animal)add('weather',day+':'+s.latitude+','+s.longitude,30,180,()=>weatherAt(s))
 if(s.news)add('news','srf',20,720,()=>newsFor(now))
 if(s.peak)fields.peak=peakFor(day,s)
 if(s.departures&&s.stationId)add('departures',s.stationId,10,30,()=>boardAt(s.stationId,now))
 if(s.snow&&s.snowId)add('snow',s.snowId,30,120,()=>snowAt(s.snowId,now))
 if(s.trip)fields.trip=tripFor(day)
 if(s.apod)add('apod',day,45,1440,()=>astronomy(day))
 if(s.air)add('air',day,1440,1440,()=>historical(day))
 if(s.ski&&s.skiId)add('ski',day+s.skiId,20,90,()=>skiAt(s.skiId,now))
 if(s.fuel)jobs.push(fuelAt(now,s).then(v=>{fields.fuel=v}))
 if(s.votes)jobs.push(votesAt(s,now).then(v=>{fields.votes=v}))
 if(s.water&&s.waterId)jobs.push(waterAt(s.waterId,now).then(v=>{fields.water=v}))
 if(s.avalanche&&s.avalancheId)jobs.push(avalancheAt(s.avalancheId,now).then(v=>{fields.avalanche=v}))
 if(s.warnings)jobs.push(warningsAt(s,now).then(v=>{fields.warnings=v}))
 if((s.agenda||s.waste)&&encrypted)add('agenda',day+':'+sha(encrypted)+s.busy,15,45,async()=>readAgenda(await load(calendarLink(unlockCalendar(encrypted)),2500000),now,s.busy))
 await Promise.allSettled(jobs)
 if(fields.snow&&now-fields.snow.time>3*3600000)delete fields.snow
 if(fields.agenda)fields.agenda=fields.agenda.filter(v=>v.finish>wall||v.start===wall)
 if(fields.departures)fields.departures={...fields.departures,rows:fields.departures.rows.filter(row=>row.time+row.delay*60000>=now)}
 if(s.waste)fields.waste=fields.agenda?.filter(v=>v.collection&&(!s.smart||v.day==='Morgen'))
 if(!s.agenda)delete fields.agenda
 return fields
}

export function withVisibleWidgets(s:Settings,now:number,data:Fields){
 const available=eligibleWidgets(s,now).filter(k=>{
  if(k==='apod'||k==='air')return !!data[k]?.picture
  if(k==='warnings')return !!data.warnings?.length
  if(k==='countdown'||k==='animal')return true
  if(k==='departures')return !!data.departures?.rows.length
  if(k==='agenda'||k==='waste')return !!data[k]?.length
  return !!data[k]
 })
 const order=todayOrder(s,available,swissTime(now).slice(0,10))
 return {...s,order}
}

export async function widgetPlan(s:Settings,calendar:string,now:number,preview=false){
 const eligible=eligibleWidgets(s,now)
 const query={...s}
 for(const k of s.order)query[k]=eligible.includes(k)
 const fields=await sources(query,calendar,now,preview)
 return {settings:withVisibleWidgets(s,now,fields),fields}
}
