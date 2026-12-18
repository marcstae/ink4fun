import {test} from 'node:test'
import assert from 'node:assert/strict'
import {runtimeHours} from '../src/server/battery.ts'

const now=Date.parse('2026-12-18T10:00Z'),end=now/60000
const run=(hours,fall,offset=0)=>Array.from({length:hours+1},(_,i)=>[end-(hours-i+offset)*60,Math.round(95-i*fall)])

test('uses measured battery drain down to the 10% warning, resists isolated ADC spikes',()=>{
 const samples=run(24,1)
 assert.equal(runtimeHours(samples,70,now),60)
 assert.equal(runtimeHours(samples,10,now),0)
 assert.equal(runtimeHours(samples,-1,now),null)
 samples[0][1]=98
 samples.at(-1)[1]=74
 assert.ok(Math.abs(runtimeHours(samples,70,now)-60)<=3)
 assert.equal(runtimeHours(samples,70,now+29*86400000),null)
 assert.equal(runtimeHours(run(23,1),70,now),null)
 assert.equal(runtimeHours(run(96,.02),70,now),null)
})

test('separates USB, gaps and recharges. More recent use has more weight',()=>{
 const recent=run(24,2)
 assert.equal(runtimeHours(recent,46,now),18)
 const combined=runtimeHours([...run(24,1,7*24),[end-60*60,-1],...recent],46,now)
 assert.equal(combined,22)
 const series=run(27,1)
 const sample=series.map(p=>[...p])
 sample[12][1]=-1
 assert.equal(runtimeHours(sample,70,now),null)
 sample[12][1]=95
 assert.equal(runtimeHours(sample,70,now),null)
 series.splice(8,9)
 assert.equal(runtimeHours(series,70,now),null)
})
