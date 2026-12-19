import {test} from 'node:test'
import assert from 'node:assert/strict'
import {request} from 'node:http'
import {once} from 'node:events'
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {generateKeyPair,SignJWT} from 'jose'
import profile from '../pb/pb_hooks/profile.json' with {type:'json'}
import {origin} from '../deploy/ota.mjs'

test('OTA requires a valid, unexpired app-specific Cloudflare JWT on the isolated prefix',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'eink-origin-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 const pair=await generateKeyPair('RS256')
 const issuer='https://example.cloudflareaccess.com',aud='a'.repeat(64)
 assert.throws(()=>origin({directory:dir}))
 await writeFile(join(dir,'manifest.bin'),'test material')
 const server=origin({team:'example',audience:aud,directory:dir,keys:pair.publicKey})
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>server.close())
 const sign=(audience=aud,expires='5m',iss=issuer)=>new SignJWT({}).setProtectedHeader({alg:'RS256',kid:'test'}).setIssuedAt().setIssuer(iss).setAudience([audience]).setExpirationTime(expires).sign(pair.privateKey)
 function get(token='',path='/ink4fun/manifest.bin',host=profile.otaHost){
  return new Promise((resolve,reject)=>{
   const req=request({host:'127.0.0.1',port:server.address().port,path,headers:{host,'Cf-Access-Jwt-Assertion':token}},res=>{res.resume();resolve(res.statusCode)})
   req.on('error',reject);req.end()
  })
 }
 const valid=await sign()
 assert.equal(await get(valid),200)
 const legacy='/eink2love/manifest.bin'
 assert.equal(await get(valid,legacy),404)
 await mkdir(join(dir,'legacy'))
 await writeFile(join(dir,'legacy/manifest.bin'),'bridge')
 await writeFile(join(dir,'legacy/fw-42.enc'),'encrypted')
 assert.equal(await get('',legacy),403)
 assert.equal(await get(await sign('bad'),legacy),403)
 assert.equal(await get(valid,legacy),200)
 assert.equal(await get(valid,'/eink2love/fw-42.enc'),200)
 assert.equal(await get(valid,'/ink4fun/fw-42.enc'),404)
 assert.equal(await get(valid,'/ink4fun/legacy/manifest.bin'),404)
 for(const bad of ['', 'x',await sign('bad'),await sign(aud,1),await sign(aud,'1h','https://other.cloudflareaccess.com')])assert.equal(await get(bad),403)
 assert.equal(await get(valid,'/manifest.bin'),404)
 assert.equal(await get(valid,'/ink4fun/manifest.bin','example.org'),404)
 assert.equal(await get(valid,'/ink4fun/%2e%2e/manifest.bin'),404)
 assert.equal(await get(valid,'/ink4fun/fw-1.bin'),404)
})
