import {sender,recipient,nameOf,other} from '../src/lib/model.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,privateDecrypt,createHash,scryptSync} from 'node:crypto'
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,statSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'

test('the sticker catalogue can grow but always contains the greeting',t=>{
 const root=mkdtempSync(join(tmpdir(),'e2l-profile-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 mkdirSync(join(root,'tools'));mkdirSync(join(root,'pb/pb_hooks'),{recursive:true})
 copyFileSync('tools/profile.mjs',join(root,'tools/profile.mjs'))
 const profile=JSON.parse(readFileSync('pb/pb_hooks/profile.example.json'))
 const valid=count=>{
  const stickers=Array.from({length:count},(_,i)=>['Sticker '+i,'Tiere'])
  writeFileSync(join(root,'pb/pb_hooks/profile.json'),JSON.stringify({...profile,stickers}))
  try{execFileSync(process.execPath,[join(root,'tools/profile.mjs')],{stdio:'pipe'});return true}catch{return false}
 }
 assert.deepEqual([23,24,28,29,99,100].map(valid),[false,true,true,true,true,false])
})
test('Only the invitation recipient can open the online credentials',t=>{
 const root=mkdtempSync(join(tmpdir(),'e2l-setup-'))
 t.after(()=>rmSync(root,{recursive:true,force:true}))
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:3072})
 const path=name=>join(root,name)
 writeFileSync(path('recipient.pub'),publicKey.export({type:'spki',format:'pem'}))
 const env={...process.env,LOVE_DIR:root,LOVE_RECIPIENT:path('recipient.pub')}
 const setup=()=>execFileSync(process.execPath,['tools/setup.mjs'],{env,encoding:'utf8'})
 const first=setup()
 for(const name of ['access.json','devices.json','Zugang-'+nameOf(recipient)+'.html'])assert.ok(!existsSync(path(name)))
 const file=name=>readFileSync(path(name))
 const saved=file('access.enc')
 const credentials=JSON.parse(privateDecrypt({key:privateKey,oaepHash:'sha256'},saved))
 const config=JSON.parse(file('server.json'))
 assert.equal(file('internal').toString().trim(),config.internal)
 for(const field of ['password','device'])assert.notEqual(credentials[recipient][field],credentials[sender][field])
 for(const user of [sender,recipient]){
  const {password,device}=credentials[user],server=config.users[user]
  for(const secret of [password,device])assert.ok(!first.includes(secret)&&!file('server.json').includes(secret))
  assert.equal(createHash('sha256').update(device).digest('hex'),server.device)
  assert.equal(scryptSync(password,server.salt,32,{N:65536,maxmem:96<<20}).toString('hex'),server.password)
 }
 setup()
 assert.deepEqual(file('access.enc'),saved)
 for(const name of ['access.enc','server.json','internal'])assert.equal(statSync(path(name)).mode&0o777,0o600)
 const local=mkdtempSync(path('local-'))
 writeFileSync(join(local,'access.json'),JSON.stringify(credentials),{mode:0o600})
 const site='https://ink4fun.example.org'
 execFileSync(process.execPath,['tools/invitations.mjs'],{env:{...process.env,LOVE_DIR:local,LOVE_ORIGIN:site}})
 for(const person of [recipient,sender]){
  const name=nameOf(person)
  const file=join(local,'Zugang-'+name+'.html')
  const html=readFileSync(file,'utf8')
  assert.equal(statSync(file).mode&0o777,0o600)
  assert.ok(html.includes(site)&&html.includes(credentials[name.toLowerCase()].password))
  if(person===recipient){
   assert.ok(html.includes('<h1>'+name+'</h1>')&&html.includes('Töörlii Nummer 24'))
   assert.ok(!/Hoi|QR-Code|Melde dich/.test(html.replace(/data:image[^"]+/g,'')))
  }
  assert.ok(!html.includes(credentials[other(person)].password))
  assert.ok(!html.includes(credentials[sender].device)&&!html.includes(credentials[recipient].device))
 }
})
