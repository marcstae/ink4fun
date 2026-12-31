import type {Pose,Sheet} from './drawing.ts'
import type {Person} from './model.ts'
import {uid} from './client.ts'

export type Draft={sheet:Sheet;request:string;inserted?:string}
export const initial=(sheet:Sheet):Draft=>({sheet,request:uid()})
export const draftKey=(me:Person,phase:number,edit?:string)=>[me,phase,edit||'paper'].join('/')
let db:Promise<IDBDatabase>|undefined,name:string|undefined
async function draftDatabase(){
 // Reuse the existing store on older installations, including browsers without enumeration.
 // Decide only once and never after an error: another name would open an empty store.
 if(!name){
  const previous='eink2love'
  const stores=await indexedDB.databases?.()
  name=!stores||stores.some(store=>store.name===previous)?previous:'ink4fun'
 }
 return name
}
function open(){
 if(db)return db
 const next:Promise<IDBDatabase>=draftDatabase().then(name=>new Promise((resolve,reject)=>{
  const r=indexedDB.open(name,1)
  r.onupgradeneeded=()=>r.result.createObjectStore('drafts')
  r.onsuccess=()=>{
   r.result.onclose=()=>{if(db===next)db=undefined}
   resolve(r.result)
  }
  r.onerror=()=>reject(r.error)
 }))
 return db=next
}
// WebKit can drop the connection while the app is in the background. Open it again once.
async function connected<T>(work:(db:IDBDatabase)=>Promise<T>):Promise<T>{
 for(let last=false;;last=true){
  const current=open()
  try{return await work(await current)}
  catch(e){
   // Several saves can fail together. Only the first one replaces the connection.
   if(db===current)db=undefined
   if(last)throw e
  }
 }
}
export const loadDraft=(key:string)=>connected<Draft|undefined>(db=>{
 const store=db.transaction('drafts').objectStore('drafts')
 return new Promise((resolve,reject)=>{
  const r=store.get(key)
  r.onsuccess=()=>{
   const draft=r.result as Draft|undefined
   if(draft){
    const sheet=draft.sheet as Sheet&{base?:{id?:string;photo?:ArrayBuffer|Blob;pose?:Pose}}
    const source=sheet.base?.photo??sheet.base?.id
    sheet.pictures??=source?[{source,pose:sheet.base?.pose}]:[]
    delete sheet.base
    sheet.stickers??=[]
   }
   resolve(draft)
  }
  r.onerror=()=>reject(r.error)
 })
})
// A repeated save writes the newest version, never the one that failed.
const newest=new Map<string,Draft|undefined>()
export function saveDraft(key:string,draft?:Draft){
 newest.set(key,draft)
 return connected<void>(db=>{
  const tx=db.transaction('drafts','readwrite')
  const store=tx.objectStore('drafts'),draft=newest.get(key)
  if(draft)store.put(draft,key)
  else store.delete(key)
  return new Promise((resolve,reject)=>{
   tx.oncomplete=()=>resolve()
   tx.onabort=()=>reject(tx.error)
   tx.onerror=e=>reject((e.target as IDBRequest).error||tx.error)
  })
 })
}
