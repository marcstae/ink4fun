export class AppError extends Error{
 status:number
 constructor(message:string,status=0){super(message);this.status=status}
}
export const message=(error:unknown)=>error instanceof Error?error.message:'Das hat nicht geklappt.'
let posts=0
// A reload would cancel whatever is still on its way to the server.
export const sending=()=>posts>0
export async function request(path:string,body?:unknown){
 let res
 const data=body===undefined?undefined:JSON.stringify(body)
 if(data)posts++
 try{
  // A card has more than half a megabyte, a sticker up to eleven. Weak mobile networks need longer for that.
  // The next poll waits for the running one, so a poll that hangs has to end soon.
  res=await fetch('/api/'+path,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(data&&data.length>1e5?120000:path==='state'?15000:35000),
   ...(path==='state'?{headers:{'X-Widget-Catalog':'2'}}:{}),
   ...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:data}:{})})
 }catch{throw new AppError('Keine Verbindung. Bitte erneut versuchen.')}
 finally{if(data)posts--}
 if(!res.ok){
  const data=await res.json().catch(()=>null)
  throw new AppError(data?.error||'Das hat nicht geklappt.',res.status)
 }
 return res
}
export async function call<T=unknown>(path:string,body?:unknown):Promise<T>{
 return (await request(path,body)).json()
}
export const imageUrl=(id:string,format:'preview'|'thumb'|'original'='preview')=>'/api/image/'+id+'?format='+format
export const readable=(ms:number,full=false)=>new Intl.DateTimeFormat('de-CH',{timeZone:'Europe/Zurich',day:'numeric',month:'short',year:full?'numeric':undefined,hour:'2-digit',minute:'2-digit'}).format(ms)
export const uid=()=>crypto.randomUUID()
export function base64(bytes:Uint8Array){
 let str=''
 for(let i=0;i<bytes.length;i+=16384)str+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(str)
}
