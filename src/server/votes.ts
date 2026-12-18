import {dayIndex} from '../lib/visibility.ts'
import {cantons,swissTime,validDay,type Municipality,type Settings} from '../lib/model.ts'
import {cached,load,plain,searchTerm} from './feed.ts'
import {check} from './security.ts'

type Region={geoLevelnummer:number|string;geoLevelname:string;resultat?:{jaStimmenInProzent?:number;gebietAusgezaehlt?:boolean}}
type Canton=Region&{gemeinden?:Region[]}
type Ballot=Canton&{vorlagenTitel:{langKey:string;text:string}[];kantone?:Canton[];provisorisch?:boolean}
type Report={abstimmtag:string;schweiz?:{vorlagen:Ballot[]};kantone?:(Region&{vorlagen:Ballot[]})[]}
export type VoteInfo={date:string;scope:string;items:{title:string;yes?:number;provisional?:boolean}[];next?:{date:string;title:string;topics?:string[]}}
const code=(k:Region)=>'ZH BE LU UR SZ OW NW GL ZG FR SO BS BL SH AR AI SG GR AG TG TI VD VS NE GE JU'.split(' ')[Number(k.geoLevelnummer)-1]||k.geoLevelname
const iso=(date:string)=>typeof date==='string'&&date.length===8?date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6):''
const admin='https://www.admin.ch/de/abstimmungstermine'
const ckan='https://ckan.opendata.swiss/api/3/action/package_show?id=echtzeitdaten-am-abstimmungstag-zu-'
export function nextFrom(html:string,day:string){
 let next:VoteInfo['next']
 const cards=html.matchAll(/<h3[^>]*>\s*Volksabstimmung vom (\d{1,2})\. (\S+) (20\d\d)\s*<\/h3>(?:(?!<h3)[\s\S]){0,350}?<p\b[^>]*>([\s\S]{0,1000}?)<\/p>/g)
 for(const [,dd,name,year,body] of cards){
  const month='Januar Februar März April Mai Juni Juli August September Oktober November Dezember'.split(' ').indexOf(name)+1
  const date=year+'-'+String(month).padStart(2,'0')+'-'+dd.padStart(2,'0')
  if(!validDay(date)||date<day||dayIndex(date)-dayIndex(day)>=180||next&&date>=next.date)continue
  const title=plain(body)
  if(title)next={date,title}
 }
 if(!next)return
 const listed=next.title.match(/^Die Schweiz stimmt über (\d+) Vorlagen ab:\s*(.+)\.$/)
 if(listed){
  const topics=listed[2].split(/(?:, | und )(?=d(?:as|er|ie) )/).map(t=>t.replace(/^(?:das|der|die) /,''))
  if(topics.length===Number(listed[1]))next.topics=topics
 }
 return next
}
async function report(kind:'eidg'|'kant',now:number){
 const day=swissTime(now).slice(0,10)
 const url=await cached('voteIndex:'+kind,now,60,1440,async()=>{
  const key=kind==='eidg'?'eidgenoessischen':'kantonalen'
  const files:{url:string}[]=JSON.parse(await load(ckan+key+'-abstimmungsvorlagen',2000000)).result.resources
  const available=files.flatMap(r=>{
   const m=typeof r?.url==='string'&&r.url.match(/^https:\/\/ogd-static\.voteinfo-app\.ch\/v1\/ogd\/sd-t-17-02-(\d{8})-(eidg|kant)Abstimmung\.json$/)
   if(!m||m[2]!==kind)return []
   const date=iso(m[1])
   return validDay(date)&&date<=day?[{day:date,url:r.url}]:[]
  }).sort((a,b)=>b.day.localeCompare(a.day))
  check(available.length)
  return available[0]
 })
 if(url)return cached('report:'+url.url,now,url.day===day?5:720,url.day===day?10:1440,async()=>{
  const data:Report=JSON.parse(await load(url.url,16000000))
  check(iso(data.abstimmtag)===url.day)
  return data
 })
}
export async function municipalities(term:unknown):Promise<Municipality[]>{
 const match=searchTerm(term)
 const federal=await report('eidg',Date.now())
 const areas=federal?.schweiz?.vorlagen.find(b=>b.kantone?.length)?.kantone
 check(areas)
 return areas.flatMap(k=>(k.gemeinden||[]).map(g=>({townId:String(g.geoLevelnummer),town:g.geoLevelname,canton:code(k)})))
  .filter(m=>cantons.includes(m.canton)&&/^\d{1,6}$/.test(m.townId)&&match(m.town)).slice(0,12)
}
export function votesFrom(s:Settings,day:string,federal?:Report,regional?:Report):VoteInfo|undefined{
 const local=s.level!=='ch',town=s.level==='town'
 const canton=local&&regional?.kantone?.find(c=>c?.vorlagen?.length&&code(c)===s.canton)
 const cantonal=canton&&regional&&(!federal||regional.abstimmtag>=federal.abstimmtag)
 const report=cantonal?regional:federal
 if(!report)return
 const date=iso(report.abstimmtag)
 if(!validDay(date)||date>day||dayIndex(day)-dayIndex(date)>150)return
 const ballots=cantonal?canton.vorlagen:report.schweiz?.vorlagen
 const area=town?s.town:local?s.canton:'Schweiz'
 const scope=local?area+' · '+(cantonal?'Kanton':'Bund'):area
 if(!Array.isArray(ballots))return
 const items=ballots.flatMap(b=>{
  if(!Array.isArray(b?.vorlagenTitel))return []
  const k=cantonal?b:b.kantone?.find(v=>v&&code(v)===s.canton)
  const region=town?k?.gemeinden?.find(v=>String(v?.geoLevelnummer)===s.townId):local?k:b
  const titles=b.vorlagenTitel.filter(t=>typeof t?.text==='string'&&t.text.trim())
  const title=(titles.find(t=>t.langKey==='de')||titles[0])?.text.trim()
  if(!region||!title)return []
  const yes=region.resultat?.jaStimmenInProzent
  return [{title:title.slice(0,260),yes:typeof yes==='number'&&yes>=0&&yes<=100?yes:undefined,provisional:!!b.provisorisch||!region.resultat?.gebietAusgezaehlt}]
 })
 if(items.length)return {scope,date,items}
}
export async function votesAt(s:Settings,now:number){
 const day=swissTime(now).slice(0,10)
 const [federal,regional,next]=await Promise.all([
  report('eidg',now),s.level!=='ch'?report('kant',now):undefined,
  cached('nextVote:'+day,now,180,1440,async()=>nextFrom(await load(admin,1000000),day))
 ])
 const past=votesFrom(s,day,federal,regional)
 if(past)return {...past,next}
 if(next)return {scope:'Bund',date:next.date,items:[],next}
}
