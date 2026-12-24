import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {sender,recipient} from '../src/lib/model.ts'
import {packSize} from '../src/lib/panel.ts'
import {device} from '../src/server/device.ts'
import {sha} from '../src/server/security.ts'

test('only widget changes wait for two slots and yield to scheduled mail',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'panel-'))
 const previous=process.env.LOVE_DIR
 process.env.LOVE_DIR=dir
 t.after(()=>{
  if(previous===undefined)delete process.env.LOVE_DIR
  else process.env.LOVE_DIR=previous
  rmSync(dir,{recursive:true,force:true})
 })
 const token='1'.repeat(64)
 writeFileSync(join(dir,'server.json'),JSON.stringify({
  internal:'0'.repeat(64),proofKey:'2'.repeat(64),
  users:{[sender]:{device:sha(token)},[recipient]:{device:sha('other')}}
 }))
 const time=Date.parse('2026-12-24T12:00:00Z'),id='123456789abcdef'
 const row={phase:4,time,id,shown:time-60000,ack:id,hash:sha('previous frame'),next:0}
 const packed=Buffer.alloc(packSize,0x11).toString('base64')
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  const q=JSON.parse(options.body)
  assert.equal(q.action,'device')
  return Response.json({...row,packed:q.cached===id?'':packed})
 })
 const poll=(seconds,power='battery')=>device(new Request('https://example.org/api/device',{headers:{
  Authorization:'Bearer '+token,'X-Visible':row.hash,'X-Power':power,'X-Widget-Wait':String(seconds)
 }}))
 for(const due of [0,249999,250000,250001,359999,361000]){
  row.next=due?time+due:0
  for(const wait of [0,1,179,180,181,360]){
   const res=await poll(wait)
   const soon=due>0&&due<=250000
   assert.equal(res.status,soon||wait?204:200)
   const next=due?Math.ceil(due/1000):1800
   assert.equal(Number(res.headers.get('X-Next')),soon||!wait?next:Math.min(wait,next))
   assert.equal(res.headers.get('X-Hash')===row.hash,!!(soon||wait))
  }
 }
 row.next=0
 row.time=Date.parse('2026-12-24T23:59:30Z')
 assert.equal((await poll(60)).headers.get('X-Next'),'14430')
 assert.equal((await poll(60,'usb')).headers.get('X-Next'),'60')
 row.ack='different'
 assert.equal((await poll(180)).status,200)
})
