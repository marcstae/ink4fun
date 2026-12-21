// Epoch milliseconds, °C, relative humidity in %, absolute humidity in g/m³.
export type Reading={temperature:number;humidity:number;at:number}
export type Outdoor=Reading&{wind?:number;precipitation?:number;mean24?:number}
export type Advice={
 kind:'dry'|'cool'|'none';minutes:number;urgent:boolean;tail:boolean;rain:boolean
 outdoor:Reading&{absolute:number};wallTemperature:number;wallHumidity:number
 text:string;reason:string
}
export type Climate=Reading&{absolute:number;dewPoint:number|null;stale:boolean;advice:Advice|null;followUp?:'dry'|'cool'}
type Previous={at:number;advice:Pick<Advice,'kind'>|null}

const hour=3600000
// Allow the 30-minute battery poll and the quarter-hour weather grid. Expire after a missed poll.
export const climateFreshMs=hour
export const validTemperature=(t:number)=>Number.isFinite(t)&&t>=-40&&t<=60
export const validClimate=(temperature:number,humidity:number)=>
 validTemperature(temperature)&&Number.isFinite(humidity)&&humidity>=0&&humidity<=100

// A wall reacts more slowly than the air. Prefer the past day to the forecast.
export function outdoorMean24(hours:readonly Pick<Reading,'at'|'temperature'>[],now:number){
 const current=Math.floor(now/hour)
 const past=new Map<number,number>(),future=new Map<number,number>()
 for(const h of hours){
  if(!validTemperature(h?.temperature)||!Number.isSafeInteger(h.at))continue
  const offset=Math.floor(h.at/hour)-current
  if(offset>-24&&offset<=0)past.set(offset,h.temperature)
  if(offset>=0&&offset<24)future.set(offset,h.temperature)
 }
 const samples=past.size>=6?past:future
 if(samples.size<6)return
 return Array.from(samples.values()).reduce((sum,t)=>sum+t,0)/samples.size
}

// Use the same saturation curve for absolute humidity and for its inverse at dew point.
const exponent=(t:number)=>17.67*t/(t+243.5)
function absoluteHumidity(t:number,rh:number){
 return 6.112*Math.exp(exponent(t))*rh*2.1674/(273.15+t)
}
function dewPoint(t:number,rh:number){
 if(!rh)return null
 if(rh===100)return t
 const gamma=exponent(t)+Math.log(rh)-Math.log(100)
 return 243.5*gamma/(17.67-gamma)
}

function airingMinutes(t:number,wind=0){
 const minutes=t<=-5?4:t<=5?5:t<=10?8:t<=15?12:t<=20?15:20
 return Number.isFinite(wind)&&wind>=25?Math.max(3,Math.round(minutes*.7)):minutes
}

function advise(room:Climate,weather:Outdoor,previous?:Advice['kind']):Advice{
 const {temperature:t,humidity:rh,absolute}=room
 const {temperature:outside,humidity,at,wind,precipitation=0,mean24=outside}=weather
 const outdoor={temperature:outside,humidity,at,absolute:absoluteHumidity(outside,humidity)}
 // Same cold-corner estimate (fRsi 0.60) and hysteresis as the reTerminal dashboard.
 const base=validTemperature(mean24)?Math.min(t,mean24):Math.min(t,outside)
 const wallTemperature=base+.6*(t-base)
 const wallHumidity=100*absolute/absoluteHumidity(wallTemperature,100)
 const rain=Number.isFinite(precipitation)&&precipitation>=.3
 const common={outdoor,wallTemperature,wallHumidity,rain}

 const damp=rh>=62||wallHumidity>=80
 const drying=previous==='dry'&&(rh>=58||wallHumidity>=76)
 if((damp||drying)&&outdoor.absolute<=absolute-1){
  const minutes=airingMinutes(outside,wind)
  const reason=rain?'Trotz Niederschlag enthält die Aussenluft weniger Wasser als die Raumluft.':
   wallHumidity>=80?'Trockene Aussenluft hilft gegen Feuchte an kalten Wänden.':
   'Draussen enthält die Luft weniger Wasser. Öffne die Fenster kurz ganz.'
  return {...common,kind:'dry',minutes,urgent:rh>=70||wallHumidity>=85,tail:!damp,text:minutes+' Min. stosslüften',reason}
 }
 const cooler=t*10-outside*10 // Compare in tenths so e.g. 32.3 - 29.3 reaches the threshold.
 const hot=t>=26&&cooler>=30
 const cooling=previous==='cool'&&t>=25&&cooler>=15
 if((hot||cooling)&&outdoor.absolute<=absolute+2){
  const reason=rain?'Draussen ist es kühler. Achte beim Lüften auf den Niederschlag.':
   'Draussen ist es kühler. Öffne wenn möglich gegenüberliegende Fenster.'
  return {...common,kind:'cool',minutes:0,urgent:t>=28,tail:!hot,text:'Zum Kühlen querlüften',reason}
 }
 const idle={...common,kind:'none' as const,minutes:0,urgent:false,tail:false}
 if(damp)return {...idle,text:'Lüften trocknet kaum',reason:outdoor.absolute>=absolute?
  'Draussen enthält die Luft mindestens so viel Wasser wie drinnen.':'Die Aussenluft ist nur wenig trockener als die Raumluft.'}
 if(hot)return {...idle,text:'Feuchte Aussenluft',reason:'Draussen ist es kühler, die Luft enthält aber deutlich mehr Wasser.'}
 if(t>=26)return {...idle,text:'Kaum Abkühlung',reason:'Die Aussenluft ist noch zu warm, um den Raum spürbar zu kühlen.'}
 return {...idle,text:'Kein Lüfttipp',reason:'Aktuell ist weder Kühlen noch Entfeuchten nötig. Das Display misst kein CO₂.'}
}

function validReading(r:Reading|null|undefined,now:number):r is Reading{
 return !!r&&validClimate(r.temperature,r.humidity)&&Number.isSafeInteger(r.at)&&r.at>0&&r.at<=now
}
export function roomClimate(indoor:Reading|null|undefined,outdoor:Outdoor|null|undefined,now:number,
 coach=true,previous?:Previous|null):Climate|null{
 if(!Number.isSafeInteger(now)||!validReading(indoor,now))return null
 const {temperature,humidity,at}=indoor
 const room:Climate={temperature,humidity,at,absolute:absoluteHumidity(temperature,humidity),
  dewPoint:dewPoint(temperature,humidity),stale:now-at>climateFreshMs,advice:null}
 if(coach&&!room.stale&&validReading(outdoor,now)&&now-outdoor.at<=climateFreshMs){
  const last=previous&&Number.isSafeInteger(previous.at)&&previous.at<=at&&now-previous.at<=climateFreshMs?previous.advice?.kind:undefined
  room.advice=advise(room,outdoor,last)
 }
 return room
}
