import type {Place} from '../lib/model.ts'
import {cached,load,plain} from './feed.ts'

function contains(polygon:string,lat:number,lon:number){
 const points=polygon.trim().split(/\s+/).map(p=>p.split(',').map(Number))
 if(points.length<4||points.some(([y,x])=>!Number.isFinite(y)||!Number.isFinite(x)))return false
 let inside=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [y,x]=points[i],[y2,x2]=points[j]
  if((y>lat)!==(y2>lat)&&lon<(x2-x)*(lat-y)/(y2-y)+x)inside=!inside
 }
 return inside
}
const labels:Record<string,string>={'Danger of road icing':'Strassenglätte','Gale force wind':'Sturmwind',Snowfall:'Schneefall',Thunderstorms:'Gewitter','Heavy rain':'Starkregen',Heat:'Hitze',Rain:'Regen',Wind:'Wind',Frost:'Frost'}
export function warningsFrom(xml:string,p:Place,now:number){
 const matches=[]
 for(const item of xml.match(/<entry\b[^>]*>[\s\S]*?<\/entry>/g)||[]){
  const field=(name:string)=>plain(item.match(new RegExp('<cap:'+name+'>([^<]*)</cap:'+name+'>'))?.[1]||'')
  if(field('status')!=='Actual'||field('scope')!=='Public'||!['Alert','Update'].includes(field('message_type')))continue
  const start=Date.parse(field('onset')||field('effective')),until=Date.parse(field('expires'))
  const rank=['Moderate','Severe','Extreme'].indexOf(field('severity'))
  if(rank<0||!(start<=now&&now<until))continue
  if(![...item.matchAll(/<cap:polygon>([^<]+)<\/cap:polygon>/g)].some(m=>contains(m[1],p.latitude,p.longitude)))continue
  const event=field('event')
  if(event)matches.push({event:labels[event]||event,rank,until,region:field('areaDesc')})
 }
 return matches.sort((a,b)=>b.rank-a.rank||b.until-a.until)
}
export async function warningsAt(p:Place,now:number){
 const feed=await cached('meteoalarm',now,10,15,()=>load('https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-switzerland',9000000))
 return feed?warningsFrom(feed,p,now):undefined
}
