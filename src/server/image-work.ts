import {Problem} from './security.ts'

// Bound the image work itself. Signed-in clients finish their upload before they queue here.
export function imageQueue(parallel:number,waiting:number,waitMs=10000){
 let active=0
 const queue:Array<()=>void>=[]
 const busy=()=>new Problem(503,'Die Bildverarbeitung ist ausgelastet. Bitte kurz warten und erneut versuchen.',3)
 return async function run<T>(signal:AbortSignal,work:()=>Promise<T>):Promise<T>{
  if(signal.aborted)throw busy()
  if(active<parallel)active++
  else{
   if(queue.length>=waiting)throw busy()
   await new Promise<void>((resolve,reject)=>{
    const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel)}
    const start=()=>{cleanup();resolve()}
    const cancel=()=>{queue.splice(queue.indexOf(start),1);cleanup();reject(busy())}
    const timer=setTimeout(cancel,waitMs)
    signal.addEventListener('abort',cancel,{once:true})
    queue.push(start)
   })
  }
  try{
   if(signal.aborted)throw busy()
   return await work()
  }finally{
   // Hand the reserved slot directly to the next client, even when decoding failed.
   const next=queue.shift()
   if(next)next()
   else active--
  }
 }
}

// A full 4096² upload can use several 64 MiB buffers. Small gallery reads have
// their own pool so a large cutout cannot block the sticker grid or a display.
export const processUpload=imageQueue(1,2)
export const processPreview=imageQueue(2,48)
