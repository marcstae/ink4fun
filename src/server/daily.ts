import sharp from 'sharp'
import {dayIndex} from '../lib/visibility.ts'
import {type Place} from '../lib/model.ts'
import {bytes,load,plain} from './feed.ts'
import {check} from './security.ts'

export function swissGrid(s:Pick<Place,'latitude'|'longitude'>){
 // swisstopo WGS84 → LV95 approximation for Swiss locations.
 const p=(s.latitude*3600-169028.66)/10000,l=(s.longitude*3600-26782.5)/10000
 const east=2600072.37+211455.93*l-10938.51*l*p-0.36*l*p*p-44.54*l**3
 const north=1200147.07+308807.95*p+3745.25*l*l+76.63*p*p-194.56*l*l*p+119.79*p**3
 return {east,north}
}
// Centre in LV95 and width in metres. Frame a bridge, square or shoreline at panel scale.
const places:[string,string,number,number,number][]=[
 ['Kapellbrücke','LU',2665965,1211550,490],
 ['Lindenhof','ZH',2683370,1247620,420],
 ['Rheinfall','SH',2688345,1281500,740],
 ['Bärengraben','BE',2601575,1199685,570],
 ['Stein am Rhein','SH',2706680,1279735,705],
 ['Schloss Chillon','VD',2560715,1140455,300],
 ['Stiftsbezirk','SG',2746260,1254320,445],
 ['Ascona','TI',2702600,1112360,580],
 ['Baden','AG',2665690,1258315,530],
 ['Bellinzona','TI',2722295,1116990,450],
 ['Rapperswil','SG',2704265,1231460,650],
 ['Basler Münster','BS',2611630,1267330,660],
 ['Murten','FR',2575455,1197575,555],
 ['Aarau','AG',2645600,1249510,585],
 ['Lausanne','VD',2538325,1152770,460],
 ['Schloss Thun','BE',2614515,1178830,675],
 ['Solothurn','SO',2607545,1228435,630],
 ['Locarno','TI',2705140,1114065,425],
 ['Neuenburg','NE',2561100,1204480,580],
 ['Bremgarten','AG',2668215,1244875,740],
 ['Sion','VS',2594160,1120290,360],
 ['Königsfelden','AG',2658480,1259220,570],
 ['Vevey','VD',2554630,1145460,545],
 ['Zug','ZG',2681540,1224625,430],
 ['Spiez','BE',2619010,1171065,620],
 ['Chur','GR',2759785,1190755,480],
 ['Schaffhausen','SH',2690175,1283365,585],
 ['Biel','BE',2585280,1221010,330],
 ['Fribourg','FR',2579255,1183840,680],
 ['Genf','GE',2500350,1117785,510],
 ['Laufenburg','AG',2646740,1268240,525]
]
function destination(day:string){
 const [title,canton,e,n,span]=places[(dayIndex(day)+13)%places.length]
 const link='https://map.geo.admin.ch/#/map?lang=de&center='+e+','+n+'&z=10&crosshair=circle'
 return {title,canton,e,n,link,span}
}

export type DayImage={title:string;link:string;date:string;credit:string;picture?:Buffer;video?:boolean;aspect?:number;centre?:{e:number;n:number;span:number}}

export async function photoForPanel(picture:Buffer){
 const source=sharp(picture,{limitInputPixels:16000000})
 const {format,autoOrient}=await source.metadata()
 check(['jpeg','png','webp','avif'].includes(format))
 const aspect=autoOrient.width/autoOrient.height
 if(aspect<.45||aspect>2.5)return {}
 const data=await source.autoOrient().resize(128,128,{fit:'inside'}).flatten({background:'white'}).greyscale().raw().toBuffer()
 // A video or a mostly white slide with small chart labels stays in the linked article.
 if(data.every(v=>v===data[0])||data.filter(v=>v>=240).length>data.length*.75)return {}
 return {picture,aspect}
}
export async function historical(day:string):Promise<DayImage>{
 const {title,canton,e,n,link,span}=destination(day)
 const box=[e-span/2,n-span/2,e+span/2,n+span/2]
 const url='https://wms.geo.admin.ch/?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=ch.swisstopo.swissimage-product_1946&STYLES=&CRS=EPSG:2056&BBOX='+box.join(',')+'&WIDTH=512&HEIGHT=512&FORMAT=image/jpeg'
 return {title:title+' · '+canton,link:link+'&layers=ch.swisstopo.swissimage-product_1946',date:'1946',credit:'© swisstopo',centre:{e,n,span},...await photoForPanel(await bytes(url))}
}

const apod='https://science.nasa.gov/apod/'
export function nasaFrom(html:string,day:string){
 const section=html.slice(html.lastIndexOf('smd-embed-post__heading')).split('</table>')[0]
 const title=plain(section.match(/<h2\b[^>]*>([\s\S]+?)<\/h2>/i)?.[1]||'')
 const meta=(key:string)=>plain(section.split(key+':</th>')[1]?.split('</td>')[0]||'')
 const published=meta('Date')
 const date=new Date(published+' UTC').toISOString().slice(0,10)
 // Date silently rolls an invalid leap day into March.
 const printedDay=published.match(/\b(\d{1,2})(?:,? \d{4})?$/)?.[1]
 if(printedDay)check(Number(printedDay)===Number(date.slice(8)))
 const credit=meta('Credit')||meta('Image Credit')||'NASA APOD'
 check(title&&dayIndex(day)-dayIndex(date)>=0&&dayIndex(day)-dayIndex(date)<=1)
 const link=section.match(/href="(https:\/\/science\.nasa\.gov\/image-article\/apod-[a-z0-9-]+\/)"/i)?.[1]||apod
 if(/<(?:iframe|video)\b/i.test(section))return {title,date,credit,link,src:'',video:true}
 const src=section.match(/<img\b[^>]*\bsrc="(https:\/\/assets\.science\.nasa\.gov\/[^"?]+)"/i)?.[1]||
  section.match(/<img\b[^>]*\bsrc="(https:\/\/assets\.science\.nasa\.gov\/[^"?]+)\?/i)?.[1]
 check(src)
 const url=new URL(src)
 check(url.origin==='https://assets.science.nasa.gov'&&/\.(?:jpe?g|png|webp)$/i.test(url.pathname))
 if(url.pathname.startsWith('/dynamicimage/'))url.search='w=800&h=800&fit=clip'
 return {title,date,credit,link,src:url.href,video:false}
}
export async function astronomy(day:string):Promise<DayImage>{
 const {src,...story}=nasaFrom(await load(apod,1400000),day)
 return src?{...story,...await photoForPanel(await bytes(src,4500000))}:story
}
