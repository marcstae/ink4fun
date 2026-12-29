import {swissTime,validDay,type Settings} from '../lib/model.ts'
import {cached,load} from './feed.ts'
import {check} from './security.ts'

const toText=(html:string)=>html.replace(/<[^<>]*>|&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ')
export function priceFrom(html:string){
 const match=toText(html).match(/\bBleifrei\s*95\s*:\s*(\d[.,]\d{2,3})\s*Fr\.?\s*\/\s*L\b/i)
 const price=Number(match?.[1].replace(',','.'))
 check(price>=.5&&price<=5)
 return price
}
export function averageFrom(html:string,day:string){
 const table=toText(html).split(/Datum Bleifrei 95 Bleifrei 98 Diesel/i)[1]?.split(' Datum ')[0]
 check(table)
 let latest
 for(const [,dd,mm,yyyy,p] of table.matchAll(/\b(\d\d)\.(\d\d)\.(\d{4}) (\d[.,]\d{2,3}) \d[.,]\d{2,3} \d[.,]\d{2,3}\b/g)){
  const date=yyyy+'-'+mm+'-'+dd,price=Number(p.replace(',','.'))
  if(price>=.5&&price<=5&&validDay(date)&&date<=day&&(!latest||date>latest.date))latest={price,date}
 }
 check(latest&&Date.parse(day)-Date.parse(latest.date)<=45*86400000)
 return latest
}
export function compareFuel(price:number,reference:number,s:Pick<Settings,'detourKm'|'consumption'|'fillLitres'>){
 // Keep the posted thousandths of a franc until rounding the full tank to cents.
 const unit=Math.round(price*1000),delta=Math.round(reference*1000)-unit
 const cost=s.detourKm*s.consumption*unit/100
 const amount=s.fillLitres*delta-cost
 const cents=Math.round(Math.abs(amount)/10+1e-9)
 const net=cents===0?0:Math.sign(amount)*cents/100
 return {net,litres:delta>0?Math.max(0,Math.ceil(cost/delta-1e-9)):null}
}
export async function fuelAt(now:number,s:Settings){
 const day=swissTime(now).slice(0,10)
 const [station,reference]=await Promise.all([
  cached('fuel:95',now,60,360,async()=>({price:priceFrom(await load('https://www.villoel.ch/preise/')),at:now})),
  s.compare?cached('avg:95:'+day,now,720,1440,async()=>averageFrom(await load('https://www.tcs.ch/de/camping-reisen/reiseinformationen/wissenswertes/fahrkosten-gebuehren/benzinpreise-schweiz.php',1200000),day)):undefined
 ])
 if(!station)return
 return {...station,comparison:reference?{...compareFuel(station.price,reference.price,s),...reference}:undefined}
}
