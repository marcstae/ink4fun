import {defaults,resolveLocal,swissTime,type Layout,type Person} from '../lib/model.ts'
import {check,sha,frameProof,assertProof,rpc,json,deviceUser,storedSettings} from './security.ts'
import {decodePack,welcome} from './render.ts'
import {displayFrame} from './widgets.ts'
import {readRoom,type Room} from './room.ts'
import {airReceipt,airFrame,airRemaining,airConfirmed,cardConfirmed,roomAfterAir} from './air.ts'

type Delivery={phase:number;id:string;shown:number;packed:string;settings:string;calendar:string;sport:string;next:number;time:number;ack:string;hash:string;indoor:Room['indoor']}
const frames=new Map<Person,{id:string;pack:Uint8Array}>()
export function nextCheck(time:number,scheduled:number,battery=true) {
 const wall=swissTime(time)
 const hour=Number(wall.slice(11,13))
 const morning=(7-hour)*3600-Number(wall.slice(14))*60-new Date(time).getUTCSeconds()
 const interval=hour>=23?7200:hour<7?Math.min(7200,morning):1800
 const seconds=scheduled?Math.max(1,Math.min(interval,Math.ceil((scheduled-time)/1000))):interval
 if(battery){
  const target=hour>=1&&hour<5?wall:swissTime(time+seconds*1000)
  const h=Number(target.slice(11,13))
  if(h>=1&&h<5){
   const [wake]=resolveLocal(target.slice(0,10)+'T05:00')
   return Math.max(1,Math.ceil((wake-time)/1000))
  }
 }
 return seconds
}
export async function device(req:Request){
 const user=deviceUser(req)
 if(req.method==='POST'){
  const {id,hash,proof,wait=180}=await json(req,600)
  check(typeof wait==='number'&&Number.isInteger(wait)&&wait>=0&&wait<=180)
  check(typeof id==='string'&&/^(white|welcome|air|[a-z0-9]{15})$/.test(id)&&typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash)&&typeof proof==='string')
  assertProof(user,id,hash,proof)
  const result=await rpc('ack',{user,id,hash,wait,...id==='air'?airReceipt(user,hash):undefined})
  if(id==='air')airConfirmed(user,hash)
  else cardConfirmed(user,id)
  return Response.json(result)
 }
 const power=req.headers.get('X-Power')||'unknown'
 const battery=Number(req.headers.get('X-Battery')??-1),wait=Number(req.headers.get('X-Wait')??0)
 const widgetWait=Number(req.headers.get('X-Widget-Wait')??0)
 const firmware=req.headers.get('X-Firmware')||'',visible=req.headers.get('X-Visible')||''
 check(/^(unknown|battery|live|usb|low)$/.test(power)&&Number.isInteger(battery)&&battery>=-1&&battery<=100&&Number.isInteger(wait)&&wait>=0&&wait<=3600)
 check(Number.isInteger(widgetWait)&&widgetWait>=0&&widgetWait<=360)
 if(power==='low')check(battery>=0&&battery<=10)
 check(/^\d{0,13}$/.test(firmware)&&(!visible||/^[a-f0-9]{64}$/.test(visible)))
 const cached=frames.get(user)
 const widgetsHidden=req.headers.get('X-Full')==='1'
 const row=await rpc<Delivery>('device',{user,battery,power,wait,firmware,visible,widgetsHidden,reading:readRoom(req.headers),cached:cached?.id||''})
 if(power==='low'||widgetsHidden||row.id==='welcome')cardConfirmed(user)
 if(power==='low')return new Response(null,{status:204,headers:{'Cache-Control':'private, no-store'}})
 const {id}=row
 function respond(page:Uint8Array|'hold',layout:Layout|'air'){
  const receipt=layout==='air'?'air':id
  const same=row.ack===receipt&&row.hash===visible
  // Only a confirmed, still visible card can have a widget-only change.
  // Keep one slot for mail even when widgets disappear from the layout.
  const target=page==='hold'?visible:sha(page)
  const widgets=layout!=='air'&&same&&visible!==''&&target!==visible
  const imminent=row.next>row.time&&row.next-row.time<=250000
  const postpone=widgets&&(imminent||widgetWait>0)
  const hash=postpone?visible:target
  let wakeAt=row.next
  if(postpone&&!imminent)wakeAt=Math.min(wakeAt||Infinity,row.time+widgetWait*1000)
  const next=nextCheck(row.time,wakeAt,power!=='usb'&&power!=='live')
  const headers={
   'X-Hash':hash,'X-Card':id,'X-Proof':frameProof(user,receipt,hash),
   'X-Next':String(layout==='air'?Math.min(airRemaining(user,row.time),next):next),'X-Layout':layout,'X-Gift':row.phase===4?'0':'1',
   'Cache-Control':'private, no-store, no-transform','Content-Type':'application/octet-stream'
  }
  if(page==='hold'||same&&visible===hash)return new Response(null,{status:204,headers})
  return new Response(new Uint8Array(page),{headers:{...headers,'Content-Length':String(page.byteLength)}})
 }
 if(id==='welcome')return respond(await welcome(),'full')
 const config=row.phase===4&&row.settings?storedSettings(JSON.parse(row.settings)):defaults
 const room={me:user,indoor:row.indoor,sport:row.sport}
 const ready=!widgetsHidden&&!wait&&(power==='usb'||(power==='live'||power==='battery')&&battery>=20)
 const air=await airFrame(room,config,row,ready?req.headers.get('X-Air')||'':'',visible)
 if(air)return respond(air,'air')
 let pack:Uint8Array|undefined
 if(id!=='white'){
  pack=cached?.id===id?cached.pack:decodePack(row.packed)
  frames.set(user,{id,pack})
 }
 const panel=roomAfterAir(room,config,row)
 const frame=await displayFrame(pack,widgetsHidden?defaults:config,row.calendar,row.time,false,panel)
 if(panel.followUp&&!frame.visible.some(k=>k==='climate'))panel.followUp(null)
 return respond(frame.page,frame.layout)
}
