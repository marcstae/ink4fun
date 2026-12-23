import test from 'node:test'
import assert from 'node:assert/strict'

// Just enough IndexedDB to lose a connection at a chosen moment.
const stored=new Map(),opened=[]
let lists=0,refuse=0
const later=run=>setTimeout(run,0)
globalThis.indexedDB={
 databases:async()=>{lists++;if(refuse-->0)throw new Error('lost');return [{name:'ink4fun'}]},
 open(name){
  const request={},connection={name,open:true,waiting:[]}
  request.result={transaction(){
   if(!connection.open)throw new Error('closed')
   const tx={},changes=[]
   tx.objectStore=()=>({put:(value,key)=>changes.push(()=>stored.set(key,value)),delete:key=>changes.push(()=>stored.delete(key)),
    get:key=>{const r={};later(()=>{r.result=stored.get(key);r.onsuccess()});return r}})
   const finish=()=>{changes.forEach(run=>run());tx.oncomplete?.()}
   if(connection.stalled)connection.waiting.push(()=>{tx.error=new Error('lost');tx.onabort()})
   else later(finish)
   return tx
  }}
  opened.push(Object.assign(connection,{lose(){this.open=false;request.result.onclose?.();this.waiting.reverse().forEach(run=>run())}}))
  later(()=>request.onsuccess())
  return request
 }
}
const {loadDraft,saveDraft}=await import('../src/lib/drafts.ts')
const draft=n=>({sheet:{lines:Array(n).fill(0),texts:[],stickers:[]},request:String(n)})

test('a failed lookup never opens another store',async()=>{
 refuse=2
 await assert.rejects(loadDraft('a'))
 assert.equal(opened.length,0)
 await saveDraft('a',draft(1))
 assert.deepEqual(opened.map(c=>c.name),['ink4fun'])
})
test('saves that fail together share one connection and keep the newest drawing',async()=>{
 const [first]=opened,before=lists
 first.stalled=true
 const saves=[2,3,4].map(n=>saveDraft('a',draft(n)))
 await new Promise(later)
 assert.equal(first.waiting.length,3)
 first.lose()
 await Promise.all(saves)
 assert.equal(stored.get('a').request,'4')
 assert.equal(opened.length,2)
 assert.equal(lists,before)
 await saveDraft('a')
 assert.equal(await loadDraft('a'),undefined)
})
