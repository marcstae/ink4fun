import type {Sheet} from './drawing.ts'
import type {Person} from './model.ts'
import {uid} from './client.ts'

export type Draft={sheet:Sheet;request:string;inserted?:string}
export const initial=(sheet:Sheet):Draft=>({sheet,request:uid()})
export const draftKey=(me:Person,phase:number,edit?:string)=>[me,phase,edit||'paper'].join('/')
let db:Promise<IDBDatabase>|undefined
async function draftDatabase(){
 // Reuse the existing store on older installations, including browsers without enumeration.
 const previous='eink2love'
 const stores=await indexedDB.databases?.().catch(()=>undefined)
 return !stores||stores.some(store=>store.name===previous)?previous:'ink4fun'
}
function open(){
 if(!db)db=draftDatabase().then(name=>new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open(name,1)
  r.onupgradeneeded=()=>r.result.createObjectStore('drafts')
  r.onsuccess=()=>{
   r.result.onclose=()=>{db=undefined}
   resolve(r.result)
  }
  r.onerror=()=>reject(r.error)
 }))
 return db
}
// WebKit can drop the connection while the app is in the background. Open it again once.
async function connected<T>(work:(db:IDBDatabase)=>Promise<T>):Promise<T>{
 try{return await work(await open())}
 catch{
  db=undefined
  return work(await open()).catch(e=>{db=undefined;throw e})
 }
}
export const loadDraft=(key:string)=>connected<Draft|undefined>(db=>{
 const store=db.transaction('drafts').objectStore('drafts')
 return new Promise((resolve,reject)=>{
  const r=store.get(key)
  r.onsuccess=()=>{
   const draft=r.result as Draft|undefined
   if(draft)draft.sheet.stickers??=[]
   resolve(draft)
  }
  r.onerror=()=>reject(r.error)
 })
})
export const saveDraft=(key:string,draft?:Draft)=>connected<void>(db=>{
 const tx=db.transaction('drafts','readwrite')
 const store=tx.objectStore('drafts')
 if(draft)store.put(draft,key)
 else store.delete(key)
 return new Promise((resolve,reject)=>{
  tx.oncomplete=()=>resolve()
  tx.onabort=()=>reject(tx.error)
  tx.onerror=e=>reject((e.target as IDBRequest).error||tx.error)
 })
})
