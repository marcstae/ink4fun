import {test} from 'node:test'
import assert from 'node:assert/strict'
import {imageQueue} from '../src/server/image-work.ts'

test('image work stays bounded, transfers slots in order and recovers after errors',async()=>{
 const run=imageQueue(1,2),order=[],signal=new AbortController().signal
 const first=Promise.withResolvers()
 const job=run(signal,()=>first.promise)
 const a=run(signal,async()=>{order.push(1);throw new Error('bad image')})
 const b=run(signal,async()=>order.push(2))
 await assert.rejects(run(signal,async()=>order.push(3)),{status:503,retryAfter:3})
 assert.deepEqual(order,[])
 first.resolve()
 await job
 await assert.rejects(a,/bad image/)
 await b
 await run(signal,async()=>order.push(4))
 assert.deepEqual(order,[1,2,4])
})

test('expired and cancelled work never runs or consumes a later slot',async()=>{
 const run=imageQueue(1,1,25),pending=Promise.withResolvers(),cancel=new AbortController()
 const signal=new AbortController().signal
 const first=run(signal,()=>pending.promise)
 const stale=run(cancel.signal,assert.fail)
 cancel.abort()
 await assert.rejects(stale,{status:503})
 await assert.rejects(run(cancel.signal,assert.fail),{status:503})
 await assert.rejects(run(signal,assert.fail),{status:503})
 const next=run(signal,async()=>42)
 pending.resolve()
 await first
 assert.equal(await next,42)
})
