import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPair,SignJWT,exportJWK} from 'jose'
import {createHash} from 'node:crypto'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {loginRedirect,finishLogin} from '../src/server/pocketid.ts'
import {sender,recipient} from '../src/lib/model.ts'
import {authenticate} from '../src/server/security.ts'
test('Pocket ID restricts signed identities, verifies state, nonce, PKCE and rejects alternative login',async t=>{
 const issuer='https://id.example.org',origin='https://love.example.org'
 const dir=await mkdtemp(join(tmpdir(),'eink-test-'))
 t.after(()=>rm(dir,{recursive:true,force:true}))
 process.env.LOVE_DIR=dir;process.env.LOVE_ORIGIN=origin
 const opt={issuer,clientId:'gift-app',clientSecret:'test-value-only',subjects:{[sender]:'m-1',[recipient]:'a-2'}}
 await writeFile(join(dir,'server.json'),JSON.stringify({internal:'9'.repeat(64),proofKey:'3'.repeat(64),pocketId:opt}))
 const keys=await generateKeyPair('RS256')
 const wrong=await generateKeyPair('RS256')
 const key={...await exportJWK(keys.publicKey),kid:'mock'}
 const discovered={issuer,authorization_endpoint:issuer+'/authorize',token_endpoint:issuer+'/token',jwks_uri:issuer+'/jwks',id_token_signing_alg_values_supported:['RS256'],response_types_supported:['code'],subject_types_supported:['public'],code_challenge_methods_supported:['S256']}
 let pkce=false,auth
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(url===issuer+'/.well-known/openid-configuration')return Response.json(discovered)
  if(url===issuer+'/jwks')return Response.json({keys:[key]})
  assert.equal(url,issuer+'/token')
  const params=new URLSearchParams(init.body)
  const code=params.get('code')
  assert.equal(params.get('redirect_uri'),origin+'/api/callback')
  const challenge=createHash('sha256').update(params.get('code_verifier')).digest('base64url')
  pkce=challenge===auth.get('code_challenge')
  const id_token=await new SignJWT({nonce:code==='wrongnonce'?'bad':auth.get('nonce')})
   .setProtectedHeader({alg:'RS256',kid:'mock'}).setSubject(code==='unknown'?'stranger':'a-2')
   .setIssuer(issuer).setAudience(opt.clientId).setIssuedAt().setExpirationTime('5m')
   .sign(code==='badsig'?wrong.privateKey:keys.privateKey)
  return Response.json({access_token:'unused',id_token,token_type:'Bearer'})
 })
 const start=await loginRedirect()
 auth=new URL(start.headers.get('Location')).searchParams
 assert.equal(auth.get('code_challenge_method'),'S256')
 assert.equal(auth.get('response_type'),'code')
 const cookie=start.headers.get('set-cookie').split(';')[0]
 const complete=async(code,state=auth.get('state'))=>{
  const req=new Request(origin+'/api/callback?code='+code+'&state='+state,{headers:{cookie}})
  return finishLogin(req,who=>Promise.resolve('signed-in='+who))
 }
 for(const response of [await complete('unknown'),await complete('wrongnonce'),await complete('badsig'),await complete('good','wrongstate')]){
  assert.match(response.headers.get('location'),/fehlgeschlagen/)
  assert.ok(!response.headers.get('set-cookie').includes('signed-in='))
 }
 const result=await complete('good')
 assert.ok(pkce)
 assert.equal(result.headers.get('Location'),'/')
 assert.ok(result.headers.get('set-cookie').includes('signed-in='+recipient))
 await assert.rejects(()=>authenticate(sender,'foo'),/Pocket ID/)
})
