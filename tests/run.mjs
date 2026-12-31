import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {existsSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'

mkdirSync('.build',{recursive:true})
if(!existsSync('.next/standalone/server.js'))throw new Error('Zuerst npm run build ausführen.')
async function testSuite(n,web){
 const root=mkdtempSync('.build/test-')
 // On macOS even a metadata change in pb_hooks can restart PocketBase in the middle of a delivery.
 const env={...process.env,LOVE_DIR:root,PB_BIND:'127.0.0.1:824'+n,PB_HOOKS_WATCH:'0',PB_ORIGIN:'http://127.0.0.1:824'+n,PORT:'324'+n,LOVE_ORIGIN:'http://127.0.0.1:324'+n,USB_TEST:'0'}
 const children=[]
 async function run(file,extra={}){
  const child=spawn(process.execPath,[file],{env:{...env,...extra},stdio:'inherit'})
  children.push(child)
  const [code]=await once(child,'exit')
  if(code)throw new Error('Fehler bei '+file+' ('+code+')')
 }
 async function start(file,url){
  const child=spawn(process.execPath,[file],{env,stdio:'inherit'})
  children.push(child)
  for(let i=0;i<60;i++){
   if(child.exitCode!==null)break
   try{
    const response=await fetch(url,{signal:AbortSignal.timeout(1200)})
    if(response.ok){await delay(160);if(child.exitCode===null)return}
   }catch{}
   await delay(250)
  }
  throw new Error(file+' startet nicht.')
 }
 try{
  await run('tools/setup.mjs')
  await start('tools/pocketbase.mjs',env.PB_ORIGIN+'/api/health')
  if(web){
   await start('tools/start.mjs',env.LOVE_ORIGIN+'/manifest.webmanifest')
   await run('tests/flow.mjs')
   await run('tests/gestures.mjs')
   for(const ENGINE of ['chromium','webkit']){
    await run('tests/photos.mjs',{ENGINE})
    await run('tests/browser.mjs',{ENGINE})
    await run('tests/studio.mjs',{ENGINE})
    await run('tests/widget-ui.mjs',{ENGINE})
    await run('tests/climate-ui.mjs',{ENGINE})
    await run('tests/resilience.mjs',{ENGINE})
   }
  }else await run('tests/server.mjs')
 }finally{
  for(const child of children.reverse())if(child.exitCode===null&&child.signalCode===null){
   const done=once(child,'exit')
   child.kill('SIGTERM')
   await done
  }
  rmSync(root,{force:true,recursive:true})
 }
}
await testSuite(3,false)
await testSuite(4,true)
