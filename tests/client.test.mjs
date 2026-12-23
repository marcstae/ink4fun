import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {call,sending} from '../src/lib/client.ts'

test('uploads get more time than small requests',async t=>{
 const limits=[]
 t.mock.method(AbortSignal,'timeout',ms=>{limits.push(ms);return new AbortController().signal})
 t.mock.method(globalThis,'fetch',async()=>Response.json({}))
 await call('state')
 await call('skip',{phase:0})
 await call('publish',{data:'A'.repeat(563840)})
 assert.deepEqual(limits,[15000,35000,120000])
})
test('only running uploads count as sending',async t=>{
 let answer
 t.mock.method(globalThis,'fetch',()=>new Promise((resolve,reject)=>answer={resolve,reject}))
 const poll=call('state')
 assert.equal(sending(),false)
 answer.resolve(Response.json({}));await poll
 const first=call('publish',{data:''}),done=answer,second=call('publish',{data:''})
 assert.equal(sending(),true)
 done.resolve(Response.json({}));await first
 assert.equal(sending(),true)
 answer.reject(new TypeError('offline'));await assert.rejects(second)
 assert.equal(sending(),false)
})
test('the service worker replaces server errors on the start page only',async()=>{
 const listeners={},page=new Response('offline')
 let answer
 const scope={URL,Promise,fetch:async()=>answer(),caches:{match:async()=>page},
  self:{location:{origin:'https://ink4fun.test'},addEventListener:(name,run)=>listeners[name]=run}}
 runInNewContext(readFileSync('public/sw.js','utf8'),scope)
 const open=(path,mode='navigate')=>{
  let result
  listeners.fetch({request:{method:'GET',mode,url:'https://ink4fun.test'+path},respondWith:r=>result=r})
  return result
 }
 for(const status of [200,304,403,404]){
  const real=new Response(null,{status:status===304?304:status});answer=()=>real
  assert.equal(await open('/'),real)
 }
 for(const status of [500,502,503,530]){
  answer=()=>new Response('',{status})
  assert.equal(await open('/'),page)
 }
 answer=()=>{throw new TypeError('offline')}
 assert.equal(await open('/'),page)
 for(const path of ['/api/state','/_next/static/x.js'])assert.equal(open(path,'cors'),undefined)
})
