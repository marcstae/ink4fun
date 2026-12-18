import {displayLayout,swissTime,widgetLimit,widgetTitles,type Settings,type Widget} from '../lib/model.ts'
import {assetPack,decodePack,place,paint,preview} from './render.ts'
import {frameSize} from '../lib/panel.ts'
import {animalBox,paintPhoto,photoBox,type PhotoSlot} from './pictures.ts'
import {detailTile} from './tiles.ts'
import {widgetPlan,type Fields,type Headline} from './sources.ts'
import type {Slot} from './calendar.ts'
import {line,paragraph,width,type Face} from './typeset.ts'
import {date,header,rule} from './section.ts'
import {weatherBox} from './weather.ts'

function headline(news:Headline,w:number,h:number,now:number){
 const posted=swissTime(news.date)
 const stamp=posted.slice(0,10)===swissTime(now).slice(0,10)?posted.slice(11):date(posted)
 const wide=w>500
 const head=header('news',wide?158:w,'SRF News',stamp)
 if(wide)return head+paragraph(180,4,w-180,h-4,news.title,['title','lead','strong','body']).svg
 const [topic,...rest]=news.title.split(/ [–—-] /)
 if(rest.length&&h>120){
  const kicker=paragraph(0,35,w,45,topic,['body','caption'])
  const start=45+kicker.height
  const title=paragraph(0,start,w,h-start,rest.join(' - '),['title','lead','strong','body'])
  if(kicker.fits&&title.fits)return head+kicker.svg+title.svg
 }
 const title=paragraph(0,31,w,h-31,news.title,['lead','strong','body','label'])
 if(!title.fits&&rest.length)return head+paragraph(0,31,w,h-31,rest.join(' - '),['lead','strong','body','label']).svg
 return head+title.svg
}

function agenda(items:Slot[],w:number,h:number){
 const columns=w>500?Math.min(3,items.length):1
 const span=Math.floor((w+24)/columns)-24
 let svg='',index=0
 for(let i=0;i<columns&&index<items.length;i++){
  const x=i*(span+24)
  if(i)svg+=rule(x-12,0,1,h)
  let y=0,lastDay=''
  while(index<items.length){
   const slot=items[index]
   const day=slot.day!==lastDay
   const allDay=day&&slot.time==='Ganztags'
   const gap=y===0?0:day?h<110?9:13:6
   const row=y+gap
   const top=row+(!y?28:day?20:0)
   const offset=allDay?0:Math.max(38,width(slot.time,'label'))+8
   if(top+14>h)break
   const faces:Face[]=items.length===1?['title','lead','strong','body']:allDay?['strong','body']:['body','caption']
   const title=paragraph(x+offset,top,span-offset,h-top,slot.title,faces)
   if(y&&!title.fits)break
   const tag=allDay?slot.time:''
   if(!y)svg+='<g transform="translate('+x+' 0)">'+header('agenda',span,slot.day,tag)+'</g>'
   else if(day)svg+=line(x,row,span,slot.day,'strong','lime')+line(x+span,row,span,tag,'label','black','end')
   if(!allDay)svg+=line(x,top,offset-6,slot.time,'label',slot.time==='Jetzt'?'red':'blue')
   svg+=title.svg
   y=top+title.height
   lastDay=slot.day
   index++
  }
 }
 return svg
}

function departures(board:NonNullable<Fields['departures']>,station:string,w:number,h:number){
 const stand=swissTime(board.at)
 const wide=w>500
 const compact=w>200&&!wide
 const span=wide?Math.floor(w*.33):w
 const name=station.replace(/Bahnhof\b/g,'Bhf.')
 let svg=header('departures',span,compact?name:'Abfahrten',stand.slice(11))
 const place=paragraph(0,30,span,wide?42:44,name,['lead','strong','body'])
 if(!compact)svg+=place.svg
 const x=wide?span+18:0,room=w-x
 let y=wide?4:compact?35:place.height+40
 if(!board.rows.length)return svg+line(x,y,room,'Keine Abfahrten')
 const rows=board.rows.slice(0,Math.ceil((h-y)/23)).map(row=>{
  const departure=swissTime(row.time)
  const when=(stand.slice(0,10)===departure.slice(0,10)?'':'+1T ')+departure.slice(11)
  const delay=row.delay?(row.delay>0?'+':'')+row.delay:''
  const route=row.line+(row.platform?' · '+row.platform:'')
  const dest=row.to.replace(/Bahnhof\b/g,'Bhf.')
  return {when,delay,route,dest}
 })
 const time=Math.max(...rows.map(r=>width(r.when,'strong')))
 const delayWidth=Math.max(...rows.map(r=>width(r.delay,'label')))
 const left=time+(delayWidth?delayWidth+6:0)+10
 const routeFace=compact?'label':'strong'
 const destWidth=room-left-Math.max(...rows.map(r=>width(r.route,routeFace)))-8
 const inline=rows.every(r=>width(r.dest,'caption')<=destWidth)
 const destFace=rows.every(r=>width(r.dest,'body')<=(inline?destWidth:room))?'body':'caption'
 for(const {when,delay,route,dest} of rows){
  if(y+(inline?15:35)>h)break
  svg+=line(x,y,time,when,'strong')+line(x+time+6,y,delayWidth,delay,'label','red')+
   line(w-1,y,room-left-1,route,routeFace,'blue','end')
  svg+=line(inline?x+left:x,inline?y:y+20,inline?destWidth:room,dest,destFace)
  y+=inline?23:48
 }
 return svg
}

function tile(kind:Widget,w:number,h:number,d:Fields,s:Settings,now:number){
 if(kind==='weather'&&d.weather)return weatherBox(d.weather,s.location,w,h)
 if(kind==='news'&&d.news)return headline(d.news,w,h,now)
 if(kind==='agenda'&&d.agenda)return agenda(d.agenda,w,h)
 if(kind==='departures'&&d.departures)return departures(d.departures,s.station,w,h)
 const metric=detailTile(kind,w,h,d,s,now)
 if(metric)return metric
 const note=kind==='avalanche'?'Bulletin auf slf.ch prüfen':kind==='agenda'?'Kalender nicht erreichbar':'Keine aktuellen Daten'
 return header(kind,w,widgetTitles[kind])+paragraph(0,32,w,h-32,note,['lead','body']).svg
}

// Photographs need the full right column. The remaining places follow the chosen order.
export function widgetSlots(s:Settings){
 const layout=displayLayout(s)
 if(layout==='full')return []
 const selected=s.order.filter(k=>s[k]).slice(0,widgetLimit)
 const priorities=[...selected.filter(k=>k==='air'||k==='apod'),...selected]
 const first=layout==='bottom'?[]:[...new Set(priorities)].slice(0,2)
 const side=selected.filter(k=>first.includes(k)),foot=selected.filter(k=>!first.includes(k))
 const y=layout==='bottom'?384:360,total=layout==='bottom'?800:600
 return [
  ...side.map((kind,i)=>({kind,x:600,y:i*480/side.length,w:200,h:480/side.length})),
  ...foot.map((kind,i)=>({kind,x:i*total/foot.length,y,w:total/foot.length,h:480-y}))
 ]
}
export function widgetMarkup(s:Settings,data:Fields,now:number,photos:PhotoSlot[]=[]){
 let markup=''
 for(const {kind,x,y,w,h} of widgetSlots(s)){
  const left=x+12,top=y+12,span=w-24,height=h-24
  if(x===600)markup+=rule(x,y+12,1,h-24)
  if(x===600&&y)markup+=rule(left,y,span)
  if(x<600)markup+=rule(left,y,span)+(x?rule(x,top,1,height):'')
  const story=kind==='apod'||kind==='air'?data[kind]:undefined
  const content=kind==='animal'?animalBox(s,swissTime(now).slice(0,10),data.weather?.code,left,top,span,height,photos):
   story?.picture?photoBox(story,left,top,span,height,photos):tile(kind,span,height,data,s,now)
  markup+='<svg x="'+left+'" y="'+top+'" width="'+span+'" height="'+height+'" overflow="hidden">'+content+'</svg>'
 }
 return markup
}
export async function decorate(page:Uint8Array,s:Settings,fields:Fields,now:number){
 const photos:PhotoSlot[]=[]
 await paint(page,widgetMarkup(s,fields,now,photos))
 await Promise.all(photos.map(slot=>paintPhoto(page,slot)))
}
export async function displayFrame(pack:Uint8Array|undefined,s:Settings,calendar:string,now:number,wait=false){
 const create=(layout:Settings['layout'])=>pack?place(pack,layout):new Uint8Array(frameSize).fill(0x11)
 if(displayLayout(s)!=='full'){
  try{
   const {settings,fields}=await widgetPlan(s,calendar,now,wait)
   const layout=displayLayout(settings),page=create(layout)
   if(layout!=='full')await decorate(page,settings,fields,now)
   return {layout,page,visible:settings.order}
  }catch{
   if(wait)throw new Error('Vorschau gerade nicht verfügbar.')
  }
 }
 return {layout:'full' as const,page:create('full'),visible:[]}
}
export async function displayPreview(s:Settings,calendar:string,data:string){
 const pack=data?decodePack(data):await assetPack('m24')
 const {page,visible}=await displayFrame(pack,s,calendar,Date.now(),true)
 return {png:await preview(page),visible}
}
