import {useEffect,useRef} from 'react'
import {request} from '../lib/client.ts'
import {isBuiltIn,type Account} from '../lib/model.ts'

// Never put private images into the service worker, HTTP cache or storage.
const thumbs=new Map<string,{image:Promise<Blob>;expires:number;version:number}>()
let owner:Account['me']|undefined
export function syncThumbnails(account?:Account){
 if(owner!==account?.me)thumbs.clear()
 owner=account?.me
 for(const [id,entry] of thumbs){
  if(entry.expires<=Date.now()||!isBuiltIn(id)&&!account?.entries.some(e=>e.id===id&&entry.version===e.version))thumbs.delete(id)
 }
}
function thumbnail(id:string,version:number){
 const cached=thumbs.get(id)
 if(cached&&cached.version===version&&cached.expires>Date.now())return cached.image
 const pending=request('image/'+id+'?format=thumb').then(r=>r.blob())
 const drop=()=>{if(thumbs.get(id)?.image===pending)thumbs.delete(id)}
 if(thumbs.size>=60)thumbs.delete(thumbs.keys().next().value!)
 thumbs.set(id,{image:pending,expires:Date.now()+120000,version})
 pending.catch(drop)
 return pending
}

export function Thumbnail({id,version=0}:{id:string;version?:number}){
 const ref=useRef<HTMLImageElement>(null)
 useEffect(()=>{
  const img=ref.current!
  let url='',active=true
  const observer=new IntersectionObserver(entries=>{
   if(!entries.some(e=>e.isIntersecting))return
   observer.disconnect()
   thumbnail(id,version).then(blob=>{
    if(active)img.src=url=URL.createObjectURL(blob)
   }).catch(()=>{if(active)img.alt='Vorschau nicht verfügbar'})
  },{rootMargin:'650px'})
  observer.observe(img)
  return ()=>{active=false;observer.disconnect();if(url)URL.revokeObjectURL(url)}
 },[id,version])
 return <img ref={ref} width="400" height="240" alt=""/>
}
