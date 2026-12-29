export async function bytes(url:string,limit=600000){
 const res=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),
   headers:{'User-Agent':'ink4fun/1.0 (personal e-paper display)'}})
 return readBytes(res,limit)
}
export async function readBytes(res:Response,limit:number){
 if(!res.ok||!res.body)throw new Error('Quelle nicht verfügbar')
 const chunks=[];let size=0
 const reader=res.body.getReader()
 while(true){
  const {value,done}=await reader.read()
  if(done)break
  if((size+=value.length)>limit){await reader.cancel();throw new Error('Quelle zu gross')}
  chunks.push(value)
 }
 return Buffer.concat(chunks)
}
export const load=async(url:string,limit?:number)=>(await bytes(url,limit)).toString('utf8')
// Stop at the next "<" as well. Otherwise a page full of open tags blocks the process for minutes.
export const plain=(text:string,limit=250)=>text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^<>]*>/g,'').replaceAll('&amp;','&').replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('&apos;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replace(/\s+/g,' ').trim().slice(0,limit).replace(/[\uD800-\uDBFF]$/,'')

const cache=new Map<string,{value?:unknown;expiry:number;until:number;inflight?:Promise<void>}>()
export function clearCalendars(){
 for(const key of cache.keys())if(key.startsWith('agenda:'))cache.delete(key)
}
// Providers that refuse the stored access. The app then asks for a new connection.
export const rejected=new Set<string>()
export function clearSport(provider:string){
 rejected.delete(provider)
 for(const key of cache.keys())if(key.startsWith(provider+':'))cache.delete(key)
}
export async function cached<T>(key:string,now:number,minutes:number,keep:number,fn:()=>Promise<T>,wait:boolean|'refresh'|'background'=true):Promise<T|undefined>{
 const item=cache.get(key)||{expiry:0,until:0}
 if(!item.inflight&&(wait==='refresh'||item.expiry<=now)){
  // Empty calendars are often still being published. Never serve one as a stale fallback.
  const emptyCalendar=(value:unknown)=>key.startsWith('agenda:')&&Array.isArray(value)&&value.length===0
  if(emptyCalendar(item.value))item.until=0
  item.inflight=fn().then(value=>{
   item.value=value;item.expiry=now+(emptyCalendar(value)?1:minutes)*60000;item.until=now+keep*60000
  }).catch(()=>{item.expiry=now+60000}).finally(()=>{delete item.inflight})
  cache.set(key,item)
  if(cache.size>56)cache.delete(cache.keys().next().value!)
 }
 if(item.inflight&&wait!=='background'&&(wait||item.until<=now))await item.inflight
 if(item.until>now)return item.value as T
}
export function searchTerm(value:unknown){
 if(typeof value!=='string'||value.trim().length<2||value.length>60)throw new Error('Ungültiger Suchbegriff')
 const fold=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
 const term=fold(value.trim())
 return (label:string)=>fold(label).includes(term)
}
