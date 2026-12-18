import {swissTime,type Settings,type Widget} from '../lib/model.ts'
import {dayIndex} from '../lib/visibility.ts'
import {line,paragraph,width,type Ink,type Face} from './typeset.ts'
import {date,header} from './section.ts'
import {countdown} from './moments.ts'
import {outline} from './peaks.ts'
import type {Fields} from './sources.ts'
import type {VoteInfo} from './votes.ts'

const stamp=(ms:number)=>date(swissTime(ms))+' '+swissTime(ms).slice(11)

export function swissMap(peak:{e:number;n:number},x:number,y:number,w:number){
 const cx=(peak.e-2480000)/1000,cy=(1300000-peak.n)/1000
 return '<g transform="translate('+x+' '+y+') scale('+w/360+')"><path d="'+outline+'" stroke="black" stroke-width="'+630/w+'" stroke-linejoin="round" fill="white"/>'+
  '<circle cx="'+cx+'" cy="'+cy+'" r="'+1980/w+'" fill="red" stroke="white" stroke-width="'+410/w+'"/></g>'
}

function summit(peak:NonNullable<Fields['peak']>,location:string,w:number,h:number){
 const altitude=peak.height+' m · '+peak.canton
 const distance=peak.km==null?'':peak.km+' km '+peak.direction
 const from=(span:number)=>{
  const text=distance&&distance+' ab '+location
  return width(text,'body')<=span?text:distance
 }
 if(w<200){
  const name=paragraph(0,32,w,46,peak.title,['title','lead'])
  const top=39+name.height
  const size=Math.min(w,Math.floor((h-top-45)*1.58))
  return header('peak',w,'Gipfel')+name.svg+line(0,top,w,altitude,'strong')+
   swissMap(peak,Math.round((w-size)/2),top+20,size)+line(0,h-15,w,from(w))
 }
 const big=w>500,size=big?Math.round(h*1.44):124
 const span=w-size-12
 const name=paragraph(0,big?32:29,big?span/2:span,big?h-28:43,peak.title,['title','lead','strong'])
 return header('peak',big?span/2:span,'Gipfel')+name.svg+swissMap(peak,w-size-5,1,size)+
  (big?line(span/2,6,span/2-4,altitude,width(altitude,'title')<=span/2-4?'title':'lead')+line(span/2,42,span/2-4,from(span/2-4)):
   line(0,76,span,altitude,width(altitude,'strong')<=span?'strong':'label'))
}

type Snow=NonNullable<Fields['snow']>
function trend(values:number[],x:number,y:number,w:number,h:number){
 const low=Math.min(...values),high=Math.max(...values)
 const scale=(h-8)/Math.max(high-low,4)
 const points=values.map((v,i)=>[Math.round(x+4+i*(w-8)/(values.length-1)),Math.round(y+h/2+((low+high)/2-v)*scale)])
 const [endX,endY]=points.at(-1)!
 return '<polyline fill="none" stroke="blue" stroke-width="3" stroke-linejoin="round" points="'+points.join(' ')+'"/>'+
  '<circle fill="blue" cx="'+endX+'" cy="'+endY+'" r="4"/>'
}
function snowTile(v:Snow,w:number,h:number){
 const time=swissTime(v.time).slice(11),height=v.elevation+' m · '+v.canton
 const delta=v.change===null?'':(v.change>0?'+':'')+v.change+' cm in 24 h'
 const value=v.cm+'',wide=w>500,tall=w<200
 const size=wide||tall?'hero':'value'
 const top=tall?42:wide&&h>80?44:32
 const unit=width(value,size)+8
 const main=line(0,top,unit,value,size)+line(unit,top+(size==='hero'?16:11),37,'cm','lead')
 if(wide){
  const x=Math.max(unit+52,Math.round(w*.31))
  const plot=Math.round(w*.29)
  const room=w-x-(delta?plot+21:0)
  const name=paragraph(x,6,room,h-46,v.name,['title','lead','strong','label'])
  let svg=header('snow',x-12,'Schneehöhe')+main+name.svg+
   line(x,h-40,room,height,'reading')+line(x,h-16,room,'WSL / SLF · '+time,'body')
  if(delta){
   if(v.history)svg+=trend(v.history,w-plot,3,plot,h-34)
   svg+=line(w-plot/2,v.history?h-22:h/2-7,plot,delta,width(delta,'lead')<=plot?'lead':'strong','blue','middle')
  }
  return svg
 }
 if(tall){
  const name=paragraph(0,88,w,43,v.name,['lead','strong','body'])
  const y=93+name.height
  return header('snow',w,'Schneehöhe',time)+main+name.svg+line(0,y,w,height,'body')+
   (v.history?trend(v.history,0,y+19,w,152-y):'')+
   line(0,177,w,delta,'strong','blue')+line(0,201,w,'WSL / SLF','body')
 }
 const station=v.name+' · '+height,room=w-unit-48
 return header('snow',w,'Schneehöhe · WSL / SLF',time)+main+
  line(w,43,room,delta,width(delta,'strong')<=room?'strong':'label','blue','end')+
  line(0,76,w,width(station,'body')<=w?station:v.name,width(station,'strong')<=w?'strong':'body')
}

type Metric={title:string;value:string;unit?:string;detail:string;note?:string;aside?:string;time?:string;tone?:Ink;until?:number;later?:string}
function measure(k:Widget,s:Settings,d:Fields):Metric|undefined{
 if(k==='fuel'&&d.fuel){
  const {price,comparison:c,at}=d.fuel
  const savings=c?c.net===0?'Kostenneutral':Math.abs(c.net).toFixed(2)+' Fr. '+(c.net>0?'gespart':'Mehrkosten'):''
  const comparison=c?.litres==null?'':c.litres>0?'Lohnt ab '+c.litres+' l':'Ohne Umweg'
  return {title:'Villoel · Bleifrei 95',value:price.toFixed(3),unit:'Fr./l',
   detail:savings?savings+' bei '+s.fillLitres+' l':'Villnachern',
   aside:comparison,
   tone:c&&c.net!==0?c.net>0?'lime':'red':'black',
   time:c?'TCS '+c.price.toFixed(2):swissTime(at).slice(11),note:c?[comparison,'TCS vom '+date(c.date)].filter(Boolean).join(' · '):s.compare?'Kein Vergleichspreis':'Stand '+stamp(at)}
 }
 if(k==='ski'&&d.ski){
  const v=d.ski
  return {title:'Anlagen offen',time:v.time,value:v.open+'/'+v.total,detail:v.title||s.resort,note:v.runs?'Pisten · '+v.runs:''}
 }
 if(k==='water'&&d.water){
  const v=d.water
  return {title:'Wasser',time:swissTime(v.at).slice(11),value:v.degrees.toFixed(1),unit:'°C',detail:s.waterStation,note:'BAFU · '+date(swissTime(v.at))}
 }
 if(k==='avalanche'&&d.avalanche){
  const v=d.avalanche
  return {title:'Lawinen · SLF',value:v.ratings[0],later:v.ratings[1],detail:v.region,until:v.until,note:'Bulletin prüfen'}
 }
}

function metric(k:Widget,w:number,h:number,m:Metric){
 const {title,time='',value,unit='',detail,tone='black',until,later}=m
 const wide=w>500,tall=w<200
 const split=wide?Math.max(248,Math.floor(w*.39)):w
 const small=!wide&&!tall
 const caption=k==='fuel'&&tall?'Villoel · 95':title
 const expiry=until?'Bis '+stamp(until):''
 const note=[!small&&expiry,m.note].filter(Boolean).join(' · ')
 const head=header(k,split,caption,small&&expiry?expiry:time)
 const top=tall?43:wide&&h>=90?42:31
 const unitWidth=unit?width(unit,'lead')+8:0
 const faces:Face[]=later?['lead','strong','label']:tall?['hero','value','title','lead','strong']:['value','title','lead','strong']
 const face=faces.find(f=>Math.max(width(value,f),width(later||'',f))+unitWidth<=split)
 const main=face?line(0,top,split-unitWidth,value,face)+
   (later?line(0,top+(tall?28:21),split,later,face):'')+
   (unit?line(width(value,face)+8,top+(face==='hero'?16:face==='value'?11:face==='title'?3:0),unitWidth,unit,'lead'):''):
  paragraph(0,top,split,tall?64:wide?44:40,value,['lead','strong','label']).svg
 if(wide){
  const extra=w-split-26
  const name=paragraph(0,0,extra,46,detail,['title','lead','strong'],tone)
  const foot=paragraph(0,0,extra,h-name.height-5,note,['reading','body','caption'])
  const y=Math.max(0,Math.floor((h-name.height-foot.height)/2))
  return head+main+'<g transform="translate('+(split+26)+' '+y+')">'+name.svg+
   '<g transform="translate(0 '+(name.height+4)+')">'+foot.svg+'</g></g>'
 }
 if(tall){
  const foot=paragraph(0,0,w,51,note,['body','caption'])
  const body=paragraph(0,111,w,h-117-foot.height,detail,['title','lead','strong','body'],tone)
  return head+main+body.svg+'<g transform="translate(0 '+(h+2-foot.height)+')">'+foot.svg+'</g>'
 }
 const room=face?w-width(value,face)-unitWidth-12:0
 const aside=m.aside??(k!=='ski'?'':width(note,'caption')>room?note.replace(/^Pisten · /,''):note)
 const summary=!aside&&note&&width(detail+' · '+note,'body')<=w?detail+' · '+note:detail
 return head+main+(aside&&width(aside,'caption')<=room?line(w,44,room,aside,width(aside,'body')<=room?'body':'caption','black','end'):'')+
  line(0,76,w,summary,width(summary,'strong')<=w?'strong':'body',tone)
}

function voteTile(v:VoteInfo,day:string,w:number,h:number){
 const item=v.items.length?v.items[dayIndex(day)%v.items.length]:undefined
 const upcoming=v.next&&(!item||v.scope==='Schweiz'&&dayIndex(day)-dayIndex(v.date)>7)
 if(!item&&!upcoming)return
 const topics=upcoming&&v.next?.topics
 const i=topics?dayIndex(day)%topics.length:0
 const title=topics?topics[i]:upcoming?v.next!.title:item!.title
 const stat=topics?'Vorlage '+(i+1)+' von '+topics.length:upcoming?'Nächste Abstimmung':item?.yes===undefined?'Auszählung offen':item.yes.toFixed(1).replace('.',',')+' % Ja'+(item.provisional?' · vorläufig':'')
 const stampDate=upcoming?date(v.next!.date):date(v.date)
 const area=upcoming?'Bund':v.scope
 const text=upcoming&&!topics?title.replace(/^Die Schweiz stimmt über /,'').replace(/ ab[.:]$/,''):title
 const wide=w>500,tall=w<200
 const part=wide?199:w
 const label=width(area,'label')+width(stampDate,'caption')<=part-37?area:area.split(' · ')[0]
 const h1=header('votes',part,label,stampDate)
 if(wide){
  const body=paragraph(part+20,0,w-part-20,h-6,text,['title','lead','strong','body'])
  const y=Math.max(6,Math.floor((h-body.height+6)/2))
  return h1+line(0,37,part,stat,'strong')+'<g transform="translate(0 '+y+')">'+body.svg+'</g>'
 }
 const name=paragraph(0,tall?37:32,w,h-(tall?83:51),text,['title','lead','strong','body','label'])
 return h1+name.svg+line(0,h-(tall?26:15),w,stat,tall&&width(stat,'lead')<=w?'lead':'strong')
}

export function detailTile(k:Widget,w:number,h:number,d:Fields,s:Settings,now:number){
 const day=swissTime(now).slice(0,10)
 if(k==='countdown'&&s.eventDate)return countdown(s,day,w,h)
 if(k==='peak'&&d.peak)return summit(d.peak,s.location,w,h)
 if(k==='snow'&&d.snow)return snowTile(d.snow,w,h)
 if(k==='votes'&&d.votes)return voteTile(d.votes,day,w,h)
 if(k==='trip'&&d.trip){
  const {title,canton,detail}=d.trip
  const wide=w>500,part=wide?Math.floor(w*.4):w
  const tag=header(k,part,'Ausflug',canton)
  if(wide)return tag+paragraph(0,30,part,h-28,title,['title','lead','strong']).svg+
   paragraph(part+20,5,w-part-20,h-5,detail,['reading','body']).svg
  if(w>200){
   const label=width(title,'label')<=w-60?header(k,w,title,canton):header(k,w,title)
   return label+paragraph(0,34,w,h-34,detail,['body','caption']).svg
  }
  const name=paragraph(0,35,w,65,title,['title','lead','strong'])
  const y=47+name.height
  return tag+name.svg+paragraph(0,y,w,h-y,detail,['body','caption']).svg
 }
 const data=measure(k,s,d)
 if(data)return metric(k,w,h,data)
}
