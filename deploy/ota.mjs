import profile from '../pb/pb_hooks/profile.json' with {type:'json'}
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRemoteJWKSet,jwtVerify} from 'jose'

// A separate listener accepts only this project's signed manifest and encrypted binaries.
export function origin({team,audience,directory,keys}){
 if(!/^[a-z0-9][a-z0-9-]{0,61}$/.test(team||'')||!/^[0-9a-f]{64}$/.test(audience||''))throw new Error('Cloudflare Access configuration missing')
 const issuer='https://'+team+'.cloudflareaccess.com'
 const jwks=keys||createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'),{timeoutDuration:4000})
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store, no-transform')
  res.setHeader('X-Content-Type-Options','nosniff')
  const stop=code=>{res.writeHead(code);res.end()}
  const [,project,file]=req.url?.match(/^\/(ink4fun|eink2love)\/(manifest\.bin|fw-[0-9]{1,10}\.enc)$/)||[]
  if(!file||!['GET','HEAD'].includes(req.method)||req.headers.host!==profile.otaHost)return stop(404)
  const token=req.headers['cf-access-jwt-assertion']
  if(typeof token!=='string'||token.length>8192)return stop(403)
  try{
   await jwtVerify(token,jwks,{algorithms:['RS256'],issuer,audience,requiredClaims:['exp','iat','aud','iss']})
  }catch{return stop(403)}
  try{
   // Old boards only accept a manifest signed for their original project.
   const data=await readFile(path.join(directory,project==='ink4fun'?'':'legacy',file))
   if(!data.length||data.length>(file==='manifest.bin'?4096:0x480000+16))return stop(404)
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length})
   res.end(req.method==='HEAD'?undefined:data)
  }catch{return stop(404)}
 })
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 origin({team:process.env.CF_TEAM,audience:process.env.CF_AUD,directory:process.env.OTA_ROOT||'/releases'}).listen(8188,'0.0.0.0')
}
