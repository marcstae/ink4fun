import {swissTime,type Area,type WaterStation,type Resort} from '../lib/model.ts'
import {cached,load,plain,searchTerm} from './feed.ts'
import {check} from './security.ts'

const aws='https://aws.slf.ch/api/'
const hydro='https://api.existenz.ch/apiv1/hydro/'
const winter='https://snow.myswitzerland.com/'
type Measure={timestamp:number;loc:string;par:string;val:number}
async function waterReadings(now:number){
 const values=await cached('temperatures',now,20,60,async()=>{
  const readings:Measure[]=JSON.parse(await load(hydro+'latest?parameters=temperature')).payload
  return readings.filter(r=>r?.par==='temperature'&&Number.isFinite(r.val)&&r.val>=-2&&r.val<=40&&Number.isFinite(r.timestamp))
   .sort((a,b)=>b.timestamp-a.timestamp)
 })
 return values?.filter(r=>r.timestamp*1000<=now&&now-r.timestamp*1000<3*3600000)
}
export async function waterStations(term:unknown):Promise<WaterStation[]>{
 const match=searchTerm(term),now=Date.now()
 const [values,places]=await Promise.all([waterReadings(now),cached('hydroPlaces',now,1440,10080,async()=>{
  const data:Record<string,{details:{name:string;'water-body-name':string}}>=JSON.parse(await load(hydro+'locations')).payload
  return Object.entries(data).map(([waterId,row])=>({waterId,waterStation:[row?.details?.['water-body-name'],row?.details?.name]
   .filter(v=>typeof v==='string'&&v.trim()).join(' · ').slice(0,90)})).filter(p=>/^\d{1,6}$/.test(p.waterId)&&p.waterStation)
 })])
 check(places&&values)
 return places.filter(p=>match(p.waterStation)&&values.some(r=>r.loc===p.waterId)).slice(0,12)
}
export async function waterAt(id:string,now:number){
 const sample=(await waterReadings(now))?.find(r=>r.loc===id)
 if(sample)return {degrees:sample.val,at:sample.timestamp*1000}
}

export async function regions(term:unknown):Promise<Area[]>{
 const match=searchTerm(term)
 const list=await cached('sectors',Date.now(),1440,10080,async()=>{
  const rows:{sector_id:string;sector_names:{de:string}}[]=JSON.parse(await load(aws+'warningregion/warnregionDefinition/current')).sectors
  return rows.filter(r=>/^\d{4}$/.test(r?.sector_id)&&typeof r.sector_names?.de==='string'&&r.sector_names.de.trim())
   .map(r=>({avalancheId:String(r.sector_id),avalancheRegion:r.sector_names.de.trim().slice(0,90)}))
 })
 check(list)
 return list.filter(r=>match(r.avalancheRegion)||match(r.avalancheId)).slice(0,12)
}
const risks={low:'1 · Gering',moderate:'2 · Mässig',considerable:'3 · Erheblich',high:'4 · Gross',very_high:'5 · Sehr gross'}
type Bulletin={validTime:{startTime:string;endTime:string};publicationTime:string;regions?:{regionID:string;name:string}[]
 dangerRatings?:{mainValue:keyof typeof risks;validTimePeriod:string;customData?:{CH?:{subdivision:string}}}[]}
export function riskFrom(bulletins:Bulletin[],id:string,now:number){
 const current=bulletins.filter(b=>Array.isArray(b?.regions)&&b.regions.some(r=>r?.regionID==='CH-'+id)&&
  Date.parse(b.publicationTime)<=now&&Date.parse(b.validTime?.startTime)<=now&&now<Date.parse(b.validTime?.endTime))
  .sort((a,b)=>Date.parse(b.publicationTime)-Date.parse(a.publicationTime))[0]
 const region=current?.regions?.find(r=>r?.regionID==='CH-'+id)?.name
 if(typeof region!=='string'||!region.trim()||!current.dangerRatings?.length)return
 const until=Date.parse(current.validTime.endTime)
 const ratings=current.dangerRatings.map(r=>{
  check(typeof r?.mainValue==='string'&&Object.hasOwn(risks,r.mainValue))
  const time=r.validTimePeriod==='earlier'?'Früh · ':r.validTimePeriod==='later'?'Spät · ':''
  check(time||r.validTimePeriod==='all_day')
  const subdivision=r.customData?.CH?.subdivision
  const sign=subdivision==='plus'?'+':subdivision==='minus'?'−':''
  return time+risks[r.mainValue].replace(' · ',sign+' · ')
 })
 return {ratings,until,region}
}
export async function avalancheAt(id:string,now:number){
 const list=await cached('bulletin',now,10,15,async()=>{
  const rows:Bulletin[]=JSON.parse(await load(aws+'bulletin/caaml/v5/de/json',8000000)).bulletins
  return rows.filter(Boolean).map(({validTime,publicationTime,regions,dangerRatings})=>({validTime,publicationTime,regions,dangerRatings}))
 })
 return list&&riskFrom(list,id,now)
}

export async function resorts(term:unknown):Promise<Resort[]>{
 const match=searchTerm(term)
 const list=await cached('resorts',Date.now(),1440,10080,async()=>{
  const index=await load(winter+'sitemap_de.xml')
  return [...index.matchAll(/<loc>https:\/\/snow\.myswitzerland\.com\/schneebericht\/([a-z0-9-]{1,85}-\d{1,5})\/<\/loc>/g)]
   .map(([,skiId])=>({skiId,resort:skiId.replace(/-\d+$/,'').replaceAll('-',' ').replace(/\b[a-z]/g,c=>c.toUpperCase())}))
 })
 check(list?.length)
 const q=typeof term==='string'?term.trim().toLowerCase().replaceAll('ä','ae').replaceAll('ö','oe').replaceAll('ü','ue'):''
 return list.filter(r=>match(r.resort)||r.resort.toLowerCase().includes(q)).slice(0,12)
}
export function skiFrom(html:string,day:string){
 const clean=html.replace(/<[^<>]*>|&nbsp;/gi,' ').replace(/\s+/g,' ')
 const stamp=clean.match(/Letzte Aktualisierung:\s*(\d\d)\.(\d\d)\.(\d{4}), ((?:[01]\d|2[0-3]):[0-5]\d)\b/)
 const lifts=clean.match(/Anlagen \(heute offen\s*\/\s*total\) (\d+)\s*\/\s*(\d+)\b/)
 const runs=clean.match(/Pisten \(heute offen\s*\/\s*total\) (\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?) km/)
 check(stamp&&stamp[3]+'-'+stamp[2]+'-'+stamp[1]===day&&lifts&&Number.isSafeInteger(+lifts[2])&&+lifts[1]<=+lifts[2]&&+lifts[2]>0)
 const title=plain(html.match(/<h1[^>]*>([\s\S]+?)<\/h1>/i)?.[1]||'').replace(/^Schneebericht /,'')
 const total=runs?+runs[2].replace(',','.'):0
 const km=runs&&Number.isFinite(total)&&total>0&&+runs[1].replace(',','.')<=total?runs[1]+'/'+runs[2]+' km':''
 return {title,open:+lifts[1],total:+lifts[2],runs:km,time:stamp[4]}
}
export const skiAt=(id:string,now:number)=>load(winter+'schneebericht/'+id+'/').then(html=>skiFrom(html,swissTime(now).slice(0,10)))
