import profile from '../../pb/pb_hooks/profile.json' with {type:'json'}
import type {Climate} from './climate.ts'

export type Person=string & {readonly person:unique symbol}
export const sender=profile.sender as Person,recipient=profile.recipient as Person
export const isPerson=(id:unknown):id is Person=>id===sender||id===recipient
export const nameOf=(p:Person)=>p[0].toUpperCase()+p.slice(1)
export const other=(p:Person)=>p===sender?recipient:sender
export type Layout='full'|'right'|'bottom'|'both'
export type Place={location:string;latitude:number;longitude:number;region:string}
export type Station={station:string;stationId:string}
export type SnowStation={snowId:string;snowStation:string}
export const widgetTitles={
 weather:'Wetter',agenda:'Kalender',news:'SRF News',departures:'ÖV-Abfahrten',peak:'Gipfel des Tages',snow:'Schneehöhe',
 countdown:'Countdown',animal:'Otter & Ente',apod:'NASA · Bild des Tages',air:'Luftbild von 1946',trip:'Ausflugsidee',
 fuel:'Villoel · Bleifrei 95',votes:'Abstimmungen',ski:'Skigebiet',avalanche:'Lawinenbulletin',water:'Wassertemperatur',
 climate:'Raumklima',garmin:'Garmin',coros:'COROS'
}
export const sportFor=(who:Person)=>who===recipient?'coros':'garmin'
export const sportModes={auto:'Automatisch',activity:'Letzte Aktivität',daily:'Tageswerte',both:'Beides'}
export type Widget=keyof typeof widgetTitles
export const widgets=Object.keys(widgetTitles) as Widget[]
export const symbols={heart:'Herz',cake:'Geburtstag',tree:'Weihnachten',plane:'Reise',star:'Stern',calendar:'Kalender'}
export const cantons='AG AI AR BE BL BS FR GE GL GR JU LU NE NW OW SG SH SO SZ TG TI UR VD VS ZG ZH'.split(' ')
export const widgetLimit=4
export function validDay(value:unknown):value is string{
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().startsWith(value)
}
export type Resort={skiId:string;resort:string}
export type Area={avalancheId:string;avalancheRegion:string}
export type WaterStation={waterId:string;waterStation:string}
export type Municipality={townId:string;town:string;canton:string}
export interface Settings extends Place,Station,SnowStation,Resort,Area,WaterStation,Municipality,Record<Widget,boolean> {
 layout:Layout; busy:boolean; calendarSource:'personal'|'shared'; order:Widget[]
 smart:boolean; pinned:Widget[]; climateCoach:boolean; sportMode:keyof typeof sportModes
 event:string; eventDate:string; symbol:keyof typeof symbols; pet:'otter'|'duck'|'both'
 compare:boolean; detourKm:number; consumption:number; fillLitres:number
 level:'ch'|'canton'|'town'
}
export const defaults:Settings={layout:'full',weather:false,news:false,peak:false,departures:false,agenda:false,busy:true,calendarSource:'personal',
 ...profile.defaults,station:'',stationId:'',snow:false,snowId:'',snowStation:'',order:[...widgets],
 countdown:false,event:'',eventDate:'',symbol:'heart',animal:false,pet:'both',apod:false,air:false,trip:false,
 fuel:false,compare:false,votes:false,level:'ch',townId:'',town:'',
 ski:false,skiId:'',resort:'',avalanche:false,avalancheId:'',avalancheRegion:'',water:false,waterId:'',waterStation:'',
 climate:false,climateCoach:true,garmin:false,coros:false,sportMode:'auto',smart:false,pinned:[]}
export function displayLayout(s:Settings):Layout{
 const keys=s.order.filter(k=>s[k])
 if(!keys.length||s.layout==='full')return 'full'
 if(keys.length>2)return 'both'
 if(keys.length===1&&!['agenda','departures','air','apod','weather','animal'].includes(keys[0]))return 'bottom'
 return 'right'
}
export const validFuel=(s:Settings)=>[s.detourKm,s.consumption,s.fillLitres].every(Number.isFinite)&&
 s.detourKm>=0&&s.detourKm<=1000&&s.consumption>=0.1&&s.consumption<=100&&s.fillLitres>=1&&s.fillLitres<=500
// Choices a widget needs beside the card. The app opens the widget, the server rejects the request.
export const required:Partial<Record<Widget,[(s:Settings)=>unknown,string]>>={
 departures:[s=>s.stationId&&s.station.trim(),'Bitte eine Haltestelle auswählen.'],
 snow:[s=>s.snowId&&s.snowStation.trim(),'Bitte eine SLF-Messstation auswählen.'],
 countdown:[s=>s.event.trim()&&s.eventDate,'Bitte ein Ereignis und ein Datum eintragen.'],
 votes:[s=>s.level!=='town'||s.townId&&s.town.trim(),'Bitte eine Gemeinde auswählen.'],
 water:[s=>s.waterId&&s.waterStation.trim(),'Bitte eine Messstelle auswählen.'],
 ski:[s=>s.skiId&&s.resort.trim(),'Bitte ein Skigebiet auswählen.'],
 avalanche:[s=>s.avalancheId&&s.avalancheRegion.trim(),'Bitte eine Warnregion auswählen.'],
 fuel:[s=>!s.compare||validFuel(s),'Bitte Strecke, Verbrauch und Tankmenge prüfen.']
}
export const incomplete=(s:Settings)=>s.layout==='full'?undefined:s.order.find(k=>s[k]&&required[k]&&!required[k][0](s))
export interface Device {seen:number; power:string; battery:number; firmware:string; ack:string; hash:string; wait:number; runtimeHours:number|null; expected:number; widgetsHidden:boolean}
// A live hour can end in deep sleep without a final status report. Allow time for a full panel refresh.
export const liveContact=(d:Pick<Device,'power'|'seen'>,now:number)=>d.power==='live'&&d.seen>0&&now-d.seen<90_000
export interface Entry {id:string; author:Person; kind:'post'|'motif'; title:string; category:string; due:number; createdAt:number; shown:number; version:number; planned:boolean; onDisplay?:boolean}
export interface Account {
 me:Person; phase:number; settings:Settings; calendarSet:boolean; sharedCalendarSet:boolean; sportSet:boolean; device:Device; ready:boolean
 entries:Entry[]; time:number; climate:Climate|null; build:string
}
// The index is the permanent asset ID. Group by occasion without renumbering the files.
export const stickerCatalog=profile.stickers.map(([title,category],i)=>({title,category,idx:i+1,id:'m'+(i+1)}))
export const photoCategory='Fotos'
export const fallbackCategory='Zeichnungen'
export const categoryKey=(label:string)=>label.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('de-CH')
export function categories(entries:Entry[]){
 const list=['Liebe','Für dich','Feiern','Winter','Memes','Tiere','Berge',photoCategory,fallbackCategory]
 for(const e of entries)if(e.kind==='motif'&&e.category&&!list.some(c=>categoryKey(c)===categoryKey(e.category)))list.push(e.category)
 return list
}
export const giftId='m24'
export const isBuiltIn=(id:string)=>stickerCatalog.some(item=>item.id===id)
export const eligible=(p:Person,phase:number)=>phase===4||phase===0&&p===recipient||phase===2&&p===sender
export const timeZone='Europe/Zurich'
export function swissTime(ms:number) {
 const parts=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ms)
 return parts.replace(' ','T')
}
export function resolveLocal(value:string) {
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return []
 const guess=Date.parse(value+':00Z')
 return [2,1].map(h=>guess-h*3600000).filter(ms=>Number.isFinite(ms)&&swissTime(ms)===value)
}
