import {displayLayout,swissTime,widgetLimit,widgetTitles,type Settings,type Widget} from '../lib/model.ts'
import {assetPack,decodePack,place,paint,preview} from './render.ts'
import {frameSize} from '../lib/panel.ts'
import {dayIndex} from '../lib/visibility.ts'
import {animalBox,paintPhoto,photoBox,type PhotoSlot} from './pictures.ts'
import {detailTile} from './tiles.ts'
import {widgetPlan,type Fields,type Headline} from './sources.ts'
import type {Slot} from './calendar.ts'
import {monthGrid,monthText} from './moments.ts'
import {line,paragraph,width,wrap,leading,type Face} from './typeset.ts'
import {badge,belowBadge,beside,date,header,rule} from './section.ts'
import {weatherBox} from './weather.ts'
import type {Room} from './room.ts'
import {climateBox} from './climate-tile.ts'

function headline(news:Headline,w:number,h:number,now:number){
 const posted=swissTime(news.date)
 const stamp=posted.slice(0,10)===swissTime(now).slice(0,10)?posted.slice(11):date(posted)
 const [topic,...rest]=news.title.split(/ [–—-] /)
 const story=rest.join(' - ')||topic
 // Avoid stranding a short word on a line of its own when a smaller strike fixes it.
 function title(x:number,y:number,room:number,height:number,text:string){
  const faces:Face[]=['title','lead','strong','body','label','caption']
  const best=faces.findIndex(f=>{
   const lines=wrap(text,room,f)
   return lines.length*leading[f]<=height+3&&!lines.some(l=>l.endsWith('-')||lines.length>1&&l.length<=3)
  })
  return paragraph(x,y,room,height,text,best>0?faces.slice(best):faces)
 }
 if(w>500){
  const span=186
  const tag=paragraph(0,34,span,h-34,rest.length?topic:'',['reading','body','caption'])
  const main=title(0,0,w-span-28,h-5,story)
  if(main.fits&&tag.fits)return header('news',span,'SRF News',stamp)+tag.svg+beside(span+28,h,main)
 }
 const head=header('news',w,'SRF News',stamp)
 if(rest.length&&h>120){
  const kicker=paragraph(0,36,w,46,topic,['reading','body','caption'])
  const top=47+kicker.height
  const main=title(0,top,w,h-top,story)
  if(kicker.fits&&main.fits)return head+kicker.svg+main.svg
 }
 const full=title(0,32,w,h-32,news.title)
 return head+(full.fits||!rest.length?full:title(0,32,w,h-32,story)).svg
}

function agenda(items:Slot[]|undefined,w:number,h:number,now:number){
 const day=swissTime(now).slice(0,10)
 function month(bottom:number){
  if(h<=300)return ''
  const top=Math.max(222,bottom+16)
  const grid=monthGrid(day,w,top+36,h)
  return grid&&line(0,top,w,monthText(day),'lead')+grid
 }
 if(!items?.length){
  const text=items?'Keine anstehenden Termine':'Kalender nicht erreichbar'
  const wide=w>500
  return header('agenda',w,'Kalender',date(day))+
   paragraph(0,38,w,h-38,text,wide?['title']:['lead','strong','body']).svg+month(0)
 }
 const columns=w>500?Math.min(3,items.length):1
 const span=Math.floor((w+24)/columns)-24
 // Each tile uses one treatment for all times and one font for all titles.
 const sample=items.slice(0,columns*Math.ceil(h/(leading.body+5)))
 const modes=w>500&&items.length<=columns?['stack']:columns===1?['header','inline','stack']:['inline','stack']
 const compose=(face:Face,mode:string)=>{
  let svg='',index=0,bottom=0,complete=0
  const together=mode==='header',compact=together&&h<100
  const timeFace=mode==='stack'?'strong':'label'
  const dateRoom=(s:Slot)=>span-30-(together?width(s.time,timeFace)+6:0)
  const dateFace=!compact&&sample.every(s=>width(s.day,'lead')<=dateRoom(s))?'lead':sample.every(s=>width(s.day,'strong')<=dateRoom(s))?'strong':'label'
  for(let i=0;i<columns&&index<items.length;i++){
   const x=i*(span+24)
   if(i)svg+=rule(x-12,0,1,h)
   let y=0,lastDay=''
   while(index<items.length){
    const slot=items[index]
    const newDay=slot.day!==lastDay
    if(together&&(!newDay||width(slot.day,dateFace)>dateRoom(slot)))break
    const indent=width(slot.time,timeFace)+9
    const longest=Math.max(...slot.title.split(' ').map(word=>width(word,face)))
    const shared=columns===1||!newDay||items[index+1]?.day===slot.day
    const offset=mode==='inline'&&shared&&longest<=span-indent?indent:0
    const gap=newDay&&!compact?12:5
    const row=y+(y?gap:0)
    const timeY=row+(newDay?compact?27:30:0)
    let top=timeY+(offset||together?0:21)
    if(newDay&&(offset||together))top=row+belowBadge(slot.title,face,timeY-row)
    if(top+leading[face]-3>h)break
    const title=paragraph(x+offset,top,span-offset,h-top,slot.title,[face])
    if(y&&!title.fits)break
    if(newDay)svg+='<g transform="translate('+x+' '+row+')">'+badge('agenda')+
     line(30,6,dateRoom(slot),slot.day,dateFace)+'</g>'
    svg+=together?line(x+span,row+7,span,slot.time,timeFace,'blue','end'):
     line(x,timeY+(offset&&leading[face]===23?3:0),span,slot.time,timeFace,'blue')
    svg+=title.svg
    y=top+title.height
    bottom=Math.max(bottom,y)
    lastDay=slot.day
    index++
    if(title.fits&&longest<=span-offset)complete++
    if(items.length<=columns)break
   }
  }
  return {svg,count:index,complete,bottom}
 }
 const faces:Face[]=w<200?['lead','reading','strong','body']:['reading','body','label']
 let result=compose(faces[0],modes[0])
 for(const face of faces)for(const mode of modes){
  if(result.complete===items.length||face===faces[0]&&mode===modes[0])continue
  const trial=compose(face,mode)
  if(trial.complete>result.complete||trial.complete===result.complete&&trial.count>result.count)result=trial
 }
 return result.svg+month(result.bottom)
}

function departures(board:NonNullable<Fields['departures']>,station:string,w:number,h:number){
 const stand=swissTime(board.at)
 const wide=w>500
 const compact=w>200&&!wide
 const span=wide?Math.floor(w*.33):w
 const name=station.replace(/Bahnhof\b/g,'Bhf.')
 let svg=header('departures',span,compact?name:'Abfahrten',stand.slice(11))
 const place=paragraph(0,belowBadge(name),span,wide?42:44,name,['lead','strong','body'])
 if(!compact)svg+=place.svg
 const x=wide?span+28:0,room=w-x
 if(wide)svg+=rule(x-14,3,1,h-6)
 let y=wide?4:compact?35:place.height+40
 if(!board.rows.length)return svg+line(x,wide?h/2-7:y,room,'Keine Abfahrten','lead')
 const rows=board.rows.slice(0,Math.ceil((h-y)/23)).map(row=>{
  const departure=swissTime(row.time)
  const days=dayIndex(departure.slice(0,10))-dayIndex(stand.slice(0,10))
  const when=(days?(days>0?'+':'')+days+'T ':'')+departure.slice(11)
  const delay=row.delay?(row.delay>0?'+':'')+row.delay:''
  const route=row.line+(row.platform?' · '+row.platform:'')
  const dest=row.to.replace(/Bahnhof\b/g,'Bhf.')
  return {when,delay,route,dest,service:row.line}
 })
 const time=Math.max(...rows.map(r=>width(r.when,'strong')))
 const delayWidth=Math.max(...rows.map(r=>width(r.delay,'label')))
 const left=time+(delayWidth?delayWidth+6:0)+10
 const routeFace=compact?'label':rows.some(r=>width(r.route,'strong')>room-left-1)?'caption':'strong'
 for(const row of rows)if(width(row.route,routeFace)>room-left-1)row.route=row.service
 const destWidth=room-left-Math.max(...rows.map(r=>width(r.route,routeFace)))-8
 const inline=rows.every(r=>width(r.dest,'caption')<=destWidth)
 const destFace=rows.every(r=>width(r.dest,'label')<=(inline?destWidth:room))?'label':'caption'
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
 if(kind==='climate')return climateBox(d.climate,w,h,s.climateCoach)
 if(kind==='weather'&&d.weather)return weatherBox(d.weather,s.location,w,h)
 if(kind==='news'&&d.news)return headline(d.news,w,h,now)
 if(kind==='agenda')return agenda(d.agenda,w,h,now)
 if(kind==='departures'&&d.departures)return departures(d.departures,s.station,w,h)
 const metric=detailTile(kind,w,h,d,s,now)
 if(metric)return metric
 const note=kind==='avalanche'?'Bulletin auf slf.ch prüfen':kind==='ski'?'Kein aktueller Bericht':
  kind==='garmin'||kind==='coros'?s.sportMode==='daily'?'Noch keine Tageswerte':s.sportMode==='activity'?'Keine Aktivität verfügbar':'Keine Sportdaten verfügbar':'Keine aktuellen Daten'
 const locations:Partial<Record<Widget,string>>={ski:s.resort.replace(/ Ag$/,' AG'),snow:s.snowStation,water:s.waterStation,avalanche:s.avalancheRegion,
  weather:s.location,departures:s.station}
 const label=locations[kind]
 const wide=w>500,y=w<200?42:32
 const head=header(kind,w,kind==='apod'?'NASA':widgetTitles[kind])
 if(wide&&label)return head+paragraph(0,y,292,h-y,label,['title','lead','strong','label']).svg+
  beside(320,h,paragraph(0,0,w-320,h-5,note,['lead']))
 const name=paragraph(0,y,w,h-y-26,label||'',['title','lead','strong','body'])
 const top=y+name.height+(label?8:0)
 return head+name.svg+paragraph(0,top,w,h-top,note,['lead','strong','label']).svg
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
export function widgetMarkup(s:Settings,data:Fields,now:number,photos:PhotoSlot[]=[],slots=widgetSlots(s)){
 let markup=''
 for(const {kind,x,y,w,h} of slots){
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
 for(const slot of widgetSlots(s)){
  const photos:PhotoSlot[]=[]
  try{
   await paint(page,widgetMarkup(s,fields,now,photos,[slot]))
   for(const photo of photos)await paintPhoto(page,photo)
  }catch{
   // A broken image or feed must not erase the other tiles.
   const {kind,x,y,w,h}=slot
   console.warn('Widget konnte nicht gezeichnet werden',kind)
   const clear='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="white"/>'
   await paint(page,clear+widgetMarkup(s,{},now,[],[slot]))
  }
 }
}
export async function displayFrame(pack:Uint8Array|undefined,s:Settings,calendar:string,now:number,wait=false,room?:Room){
 const create=(layout:Settings['layout'])=>pack?place(pack,layout):new Uint8Array(frameSize).fill(0x11)
 if(displayLayout(s)==='full')return {layout:'full' as const,page:create('full'),visible:[]}
 const {settings,fields}=await widgetPlan(s,calendar,now,wait,room)
 const layout=displayLayout(settings),page=create(layout)
 if(layout!=='full')await decorate(page,settings,fields,now)
 const calendarIssue=!s.agenda?undefined:!fields.agenda?'unavailable':!fields.agenda.length?'empty':
  !settings.order.includes('agenda')?'capacity':undefined
 return {layout,page,visible:settings.order,calendarIssue}
}
export async function displayPreview(s:Settings,calendar:string,data:string,room?:Room){
 const pack=data?decodePack(data):await assetPack('m24')
 const {page,visible,calendarIssue}=await displayFrame(pack,s,calendar,Date.now(),true,room)
 return {png:await preview(page),visible,calendarIssue}
}
