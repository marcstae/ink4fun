// A deployment represents exactly one pair. Reads and state transitions share a transaction.
function handle(app,q,now){
 const {sender,recipient}=require(__hooks+'/profile.json')
 const ok=(data={ok:true})=>({data})
 const fail=(status,error)=>({status,data:{error}})
 const missing=()=>fail(404,'Nicht mehr verfügbar.')
 const conflict=()=>fail(409,'Der Stand hat sich geändert. Bitte neu öffnen.')
 const create=name=>new Record(app.findCollectionByNameOrId(name))
 const records=(table,where,params={},order='',limit=1)=>app.findRecordsByFilter(table,where,order,limit,0,params)
 const find=(table,where,params)=>records(table,where,params)[0]
 const session=()=>find('love_sessions','digest={:digest} && expires>{:now}',{digest:q.session,now})
 const command=q.action
 if(command==='login'){
   app.db().newQuery('DELETE FROM love_sessions WHERE expires<={:now}').bind({now}).execute()
   const row=create('love_sessions')
   row.set('person',q.user);row.set('digest',q.session);row.set('key',q.keys?q.keys[q.user]:'');row.set('expires',now+60*86400000)
   app.save(row);return ok()
 }
 const unit=command==='device'||command==='ack'||command==='refreshSport'
 const login=unit?null:session()
 // The web service names the current credential of each person. Adopt sessions from before this field once.
 const key=login&&q.keys?q.keys[login.getString('person')]:''
 if(key&&!login.getString('key')){login.set('key',key);app.save(login)}
 if(!unit&&(!login||key&&login.getString('key')!==key))return fail(401,'Bitte erneut anmelden.')
 if(command==='logout'){app.delete(login);return ok()}
 const me=unit?q.user:login.getString('person')
 if(me!==sender&&me!==recipient)return fail(403,'Kein Zugang.')
 const partner=me===sender?recipient:sender
 const person=who=>find('love_people','person={:who}',{who})
 const self=person(me)
 const indoor=()=>{
  try{return JSON.parse(self.getString('climate')||'null')}catch{return null}
 }
 const gift=app.findAllRecords('love_gift')[0]
 // Older installations may still be waiting for a hardware ACK in 1 or 3.
 const stage=gift.getInt('phase')
 const phase=stage===0?0:stage<=2&&(unit||me===sender)?2:4
 const entry=id=>find('love_entries','id={:id}',{id})
 const read=r=>r&&(r.getString('kind')==='motif'||r.getString('author')===me||r.getInt('due')<=now)
 const payload=r=>app.findRecordById('love_pictures',r.getString('picture')).getString('data')
 const view=r=>({id:r.id,author:r.getString('author'),title:r.getString('title'),kind:r.getString('kind'),category:r.getString('category'),
  due:r.getInt('due'),createdAt:r.getInt('createdAt'),shown:r.getInt('shown'),version:r.getInt('version'),planned:r.getBool('planned')})
 const device=r=>({seen:r.getInt('seen'),battery:r.getInt('battery'),power:r.getString('power'),
  firmware:r.getString('firmware'),ack:r.getString('ack'),hash:r.getString('hash'),wait:r.getInt('wait')})
 const current=()=>{
  // Each opening card gets its first turn even if another drawing arrives first.
  const id=gift.getString(me===sender?'first':'reply')
  const opening=id?entry(id):null
  if(!phase||phase===2&&me===recipient||opening&&!opening.getInt('shown'))return opening
  return records('love_entries','kind="post" && author={:partner} && due<={:now}',{partner,now},'-due,-planned,-createdAt,-id')[0]
 }
 if(command==='device'){
  if(q.reading&&q.power!=='low'){
   const {temperature,humidity,age}=q.reading
   const at=now-age*1000,last=indoor()
   if(!last||!Number.isFinite(last.at)||last.at<=at||last.at>now)
    self.set('climate',JSON.stringify({temperature,humidity,at}))
  }
  // One reading per hour on battery. A single marker separates discharges at USB power.
  const log=JSON.parse(self.getString('batteryLog')||'[]')
  const minute=Math.floor(now/60000),last=log[log.length-1]
  const wired=q.power==='usb'
  const sample=['battery','live','low'].includes(q.power)&&q.battery>=0
  const record=(wired&&last&&last[1]>=0)||(sample&&(!last||last[1]<0||minute-last[0]>=60))
  if(record||log.length&&log[0][0]<minute-28*1440){
   if(record)log.push([minute,wired?-1:q.battery])
   self.set('batteryLog',JSON.stringify(log.filter(p=>p[0]>=minute-28*1440).slice(-1344)))
  }
  for(const k of ['battery','power','firmware','wait','widgetsHidden'])self.set(k,q[k])
  if(typeof q.visible==='string'&&self.getString('hash')!==q.visible)self.set('ack','')
  self.set('seen',now);app.save(self)
  if(q.power==='low')return ok()
  const card=current()
  const next=phase===4?records('love_entries','kind="post" && author={:partner} && due>{:now}',{partner,now},'due')[0]:null
  const id=card?card.id:(phase<4&&me===recipient?'welcome':'white')
  const settings=phase===4?self.getString('settings'):''
  const need=!!card&&q.cached!==id
  return ok({phase,id,shown:card?card.getInt('shown'):0,packed:need?payload(card):'',settings,calendar:settings?self.getString('calendar'):'',sport:settings?self.getString('sport'):'',indoor:indoor(),
    next:next?next.getInt('due'):0,time:now,ack:self.getString('ack'),hash:self.getString('hash')})
 }
 if(command==='ack'){
   const active=current()
   const id=active?active.id:phase<4&&me===recipient?'welcome':'white'
   if(q.id==='air'){
     // The panel may take half a minute. A new card could already be due.
     if(stage!==4||q.base!==id||!active||!active.getInt('shown'))return conflict()
     if(!Number.isSafeInteger(q.started)||q.started>now||now-q.started>=15*60000)return conflict()
     if(self.getString('ack')!==id&&(self.getString('ack')!=='air'||self.getString('hash')!==q.hash))return conflict()
   }else{
     if(q.id!==id)return conflict()
     if(active&&!active.getInt('shown')){active.set('shown',now);app.save(active)}
     if(stage===3){gift.set('phase',4);app.save(gift)}
   }
   self.set('ack',q.id);self.set('hash',q.hash);self.set('seen',now);self.set('wait',q.wait);app.save(self)
   return ok()
 }
 if(command==='state'){
   const ready=phase===0&&[sender,recipient].every(who=>{
     const d=device(person(who))
     return now-d.seen<45000 && d.ack===(who===sender?'white':'welcome') && !d.wait
   })
   const where='kind="motif" || author={:me} || due<={:now}'
   const active=[gift.getString('first'),gift.getString('reply')]
   const entries=records('love_entries',where,{me,now},'-due,-id',0).filter(r=>phase===4||active.includes(r.id)).map(view)
   const {ack,seen,power}=device(person(partner))
   return ok({me,phase,time:now,ready,entries,recipient:{ack,seen,power},indoor:indoor(),
    device:{...device(self),widgetsHidden:self.getBool('widgetsHidden')},batteryLog:self.getString('batteryLog'),
    calendarSet:!!self.getString('calendar'),sportSet:!!self.getString('sport'),settings:JSON.parse(self.getString('settings')||'{}')})
 }
 if(command==='picture'){
   const row=entry(q.id)
   if(!read(row))return missing()
   const picture=app.findRecordById('love_pictures',row.getString('picture'))
   const sticker=q.sticker&&row.getString('kind')==='motif'&&picture.getString('sticker')
   return ok(sticker?{sticker}:{data:picture.getString('data'),id:row.id})
 }
 if(command==='preview'){
   const card=current()
   return ok({calendar:self.getString('calendar'),sport:self.getString('sport'),data:card?payload(card):'',me,indoor:indoor()})
 }
 if(command==='sport'||command==='refreshSport'){
   // A delayed token refresh must never restore a disconnected or replaced account.
   if(command==='refreshSport'&&(!q.previous||q.previous!==self.getString('sport')))return conflict()
   self.set('sport',q.sport)
   app.save(self)
   return ok()
 }
 if(command==='settings'){
   if(me===recipient?q.settings.garmin:q.settings.coros)return fail(403,'Falsches Sportkonto.')
   if(q.previousPins){
     const saved=JSON.parse(self.getString('settings')||'{}')
     const pins=(saved.pinned||(saved.agenda?['agenda']:[])).filter(k=>saved[k]&&q.settings.order.includes(k))
     if(pins.length!==q.previousPins.length||pins.some(k=>!q.previousPins.includes(k)))
       return fail(409,'Die angehefteten Widgets wurden auf einem anderen Gerät geändert. Öffne «Display» erneut.')
   }
   if(typeof q.calendar==='string')self.set('calendar',q.calendar)
   self.set('settings',JSON.stringify(q.settings))
   app.save(self);return ok()
 }
 if(command==='skip'){
   if(phase!==q.phase||phase===4)return conflict()
   gift.set('phase',4);app.save(gift);return ok()
 }
 if(command==='publish'){
   const old=find('love_entries','author={:me} && request={:request}',{me,request:q.request})
   if(old)return old.getString('fingerprint')===q.fingerprint?ok(view(old)):conflict()
   const post=q.kind==='post',planned=!!q.due,due=q.due||now
   if(phase!==4&&(!post||planned||!(phase===0&&me===recipient||phase===2&&me===sender)))return conflict()
   if(phase!==q.phase)return conflict()
   if(planned&&(due<=now||!post))return fail(400,'Der Zeitpunkt muss in der Zukunft liegen.')
   if(planned&&find('love_entries','kind="post" && author={:me} && planned=true && due>{:now} && due>{:a} && due<{:b}',{me,now,a:due-300000,b:due+300000}))return fail(409,'Zwischen zwei geplanten Karten bitte fünf Minuten frei lassen.')
   let data=q.data
   if(q.source){
    const original=entry(q.source)
    if(!read(original)||original.getString('kind')!=='motif')return missing()
    data=payload(original)
   }
   if(!data||data.length!==563840)return fail(400,'Bild fehlt.')
   const picture=create('love_pictures');picture.set('data',data)
   if(!post&&q.sticker)picture.set('sticker',q.sticker)
   app.save(picture)
   const row=create('love_entries')
   const fields={author:me,kind:q.kind,picture:picture.id,title:q.title,category:q.category||'',due,createdAt:now,
     version:1,request:q.request,fingerprint:q.fingerprint,planned}
   for(const key in fields)row.set(key,fields[key])
   app.save(row)
   if(phase===0||phase===2){
    gift.set(phase===0?'first':'reply',row.id);gift.set('phase',phase+2);app.save(gift)
   }
   return ok(view(row))
 }
 if(command==='delete'||command==='reschedule'){
   const row=entry(q.id)
   if(!read(row))return missing()
   if(row.getInt('version')!==q.version)return conflict()
   const mine=row.getString('author')===me
   const future=row.getInt('due')>now
   if(!mine&&(future||row.getString('kind')==='motif'))return missing()
   if(phase!==4||future!==q.future)return conflict()
   if(stage<3&&row.id===gift.getString('first'))return fail(409,'Diese Karte wird noch zum Antworten gebraucht.')
   if(command==='delete'){
     const image=app.findRecordById('love_pictures',row.getString('picture'))
     app.delete(row);app.delete(image);return ok()
   }
   if(!future||!mine||q.due<=now)return conflict()
   if(find('love_entries','id!={:id} && kind="post" && planned=true && author={:me} && due>{:now} && due>{:a} && due<{:b}',{id:q.id,me,now,a:q.due-300000,b:q.due+300000}))return fail(409,'Zwischen zwei geplanten Karten bitte fünf Minuten frei lassen.')
   row.set('due',q.due);row.set('version',q.version+1)
   if(q.data){
    const pic=app.findRecordById('love_pictures',row.getString('picture'));pic.set('data',q.data);app.save(pic)
   }
   app.save(row);return ok(view(row))
 }
 if(command==='identity')return ok({me,phase})
 return missing()
}
module.exports={handle}
