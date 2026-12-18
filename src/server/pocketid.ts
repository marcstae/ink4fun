import {createHmac} from 'node:crypto'
import {EncryptJWT,jwtDecrypt} from 'jose'
import * as oidc from 'openid-client'
import {appOrigin,config,Problem} from './security.ts'
import {sender,recipient,type Person} from '../lib/model.ts'

export type PocketID={issuer:string;clientId:string;clientSecret:string;subjects:Record<Person,string>}
const flowName='__Host-e2l-flow'
const callback=()=>appOrigin()+'/api/callback'
const flowKey=()=>createHmac('sha256',config().proofKey).update('pocket-id/authorization-flow').digest()
let discovery:Promise<oidc.Configuration>|undefined
function settings(){
 const cfg=config().pocketId
 if(!cfg)throw new Problem(404,'Anmeldung nicht eingerichtet.')
 if(!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(cfg.issuer)||!appOrigin().startsWith('https://')||
    !cfg.clientId||!cfg.clientSecret||!cfg.subjects?.[sender]||!cfg.subjects[recipient]||cfg.subjects[recipient]===cfg.subjects[sender])
  throw new Problem(503,'Pocket ID ist unvollständig eingerichtet.')
 return cfg
}
function client(){
 const cfg=settings()
 return discovery??=oidc.discovery(new URL(cfg.issuer),cfg.clientId,cfg.clientSecret,oidc.ClientSecretBasic(cfg.clientSecret),
  {timeout:8,execute:[oidc.enableNonRepudiationChecks]}).catch(e=>{discovery=undefined;throw e})
}
function flowCookie(value:string){
 return flowName+'='+value+'; Path=/; Secure; SameSite=Lax; HttpOnly; Max-Age='+(value?300:0)
}
export async function loginRedirect(){
 const provider=await client()
 const state=oidc.randomState(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier()
 const url=oidc.buildAuthorizationUrl(provider,{response_type:'code',redirect_uri:callback(),scope:'openid',
   state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'})
 const token=await new EncryptJWT({state,nonce,verifier}).setProtectedHeader({alg:'dir',enc:'A256GCM'})
  .setAudience(callback()).setIssuedAt().setExpirationTime('5m').encrypt(flowKey())
 return new Response(null,{status:303,headers:{'Set-Cookie':flowCookie(token),Location:url.href}})
}
export async function finishLogin(request:Request,session:(who:Person)=>Promise<string>){
 const response=new Response(null,{status:303,headers:{'Set-Cookie':flowCookie(''),Location:'/'}})
 try{
  const cfg=settings()
  const token=request.headers.get('cookie')?.split(/;\s*/).find(c=>c.startsWith(flowName+'='))?.slice(flowName.length+1)
  if(!token)throw new Error()
  const {payload}=await jwtDecrypt(token,flowKey(),{audience:callback(),keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']})
  const {state,nonce,verifier}=payload
  if(typeof state!=='string'||typeof nonce!=='string'||typeof verifier!=='string')throw new Error()
  const url=new URL(callback());url.search=new URL(request.url).search
  const tokens=await oidc.authorizationCodeGrant(await client(),url,{expectedState:state,expectedNonce:nonce,pkceCodeVerifier:verifier,idTokenExpected:true})
  const claims=tokens.claims()
  const user=[sender,recipient].find(candidate=>claims?.sub===cfg.subjects[candidate])
  if(!user||claims?.iss!==cfg.issuer)throw new Error()
  response.headers.append('Set-Cookie',await session(user))
 }catch{
  response.headers.set('Location','/?anmeldung=fehlgeschlagen')
 }
 return response
}
