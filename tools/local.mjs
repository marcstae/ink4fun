// One local process group for an offline dress rehearsal or a USB-only desk setup.
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import './setup.mjs'
const children=[]
let stopping=false
function stop(code){
 if(stopping)return
 stopping=true
 for(const c of children)if(c.exitCode===null)c.kill('SIGTERM')
 process.exitCode=code
}
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>stop(0))
function start(bin,args,optional=false){
 const child=spawn(bin,args,{stdio:'inherit'})
 children.push(child)
 child.on('exit',code=>{if(!stopping&&!optional)stop(code??1)})
 child.on('error',e=>{console.error(e.message);stop(1)})
}
async function ready(url){
 for(let i=0;i<80&&!stopping;i++){
  try{if((await fetch(url,{signal:AbortSignal.timeout(900)})).ok)return true}catch{}
  await wait(250)
 }
 if(!stopping){console.error('Dienst nicht bereit',url);stop(1)}
 return false
}
start(process.execPath,['tools/pocketbase.mjs'])
if(await ready('http://127.0.0.1:8240/api/health')){
 start(process.execPath,['tools/start.mjs'])
 if(await ready('http://127.0.0.1:3240/manifest.webmanifest')&&process.argv.includes('--usb')){
  const python=process.env.PYTHON||'.venv/bin/python'
  for(const port of ['/dev/cu.usbserial-10','/dev/cu.usbserial-110']){
   start(python,['tools/usb.py','bridge',port],true)
  }
 }
}
