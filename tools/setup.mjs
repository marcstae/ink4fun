// Only this machine keeps the clear-text login slips and device tokens.
import {sender,recipient} from './profile.mjs'
import {mkdirSync, writeFileSync, existsSync, readFileSync} from 'node:fs'
import {randomBytes, scryptSync, createHash, publicEncrypt} from 'node:crypto'
import path from 'node:path'
process.umask(0o077)
const dir = process.env.LOVE_DIR || '.private'
const recipientKey = process.env.LOVE_RECIPIENT
mkdirSync(dir,{recursive:true,mode:0o700})
const file = name => path.join(dir,name)
const secret = () => randomBytes(32).toString('hex')
const write = (name,value) => writeFileSync(file(name),JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600})
let access
if (recipientKey && existsSync(file('access.json'))) throw new Error('Lokale und Online-Zugänge getrennt anlegen.')
if (!existsSync(file('access.json')) && !existsSync(file('access.enc'))) {
  if (existsSync(file('server.json'))) throw new Error('Vorhandene Installation. Zugangsdaten aus dem Backup verwenden.')
  const users={}
  for(const who of [recipient,sender]) {
    users[who]={password:randomBytes(15).toString('base64url'),device:secret()}
  }
  access=users
  if(recipientKey){
    const encrypted=publicEncrypt({key:readFileSync(recipientKey),oaepHash:'sha256'},Buffer.from(JSON.stringify(users)))
    writeFileSync(file('access.enc'),encrypted,{flag:'wx',mode:0o600})
  }else write('access.json',users)
}
if (!existsSync(file('server.json'))) {
 access??=JSON.parse(readFileSync(file('access.json'),'utf8'))
 const users={}
 for(const [who,{password,device}] of Object.entries(access)) {
   const salt=secret()
   users[who]={salt,password:scryptSync(password,salt,32,{N:65536,maxmem:96<<20}).toString('hex'),
    device:createHash('sha256').update(device).digest('hex')}
 }
 write('server.json',{users,internal:secret(),calendarKey:secret(),proofKey:secret()})
}
const cfg=JSON.parse(readFileSync(file('server.json'),'utf8'))
if(!cfg.users?.[sender]||!cfg.users[recipient])throw new Error('Die Konten in profile.json und server.json stimmen nicht überein.')
if(!/^[0-9a-f]{64}$/.test(cfg.internal))throw new Error('Serverkonfiguration prüfen.')
if(!existsSync(file('internal')))writeFileSync(file('internal'),cfg.internal+'\n',{flag:'wx',mode:0o600})
if(readFileSync(file('internal'),'utf8').trim()!==cfg.internal)throw new Error('Die internen Schlüssel passen nicht zusammen.')
if(!recipientKey&&!existsSync(file('devices.json')))write('devices.json',{host:'',wifi:[]})
console.info(recipientKey?'Serverzugänge für den Mac verschlüsselt.':'Zugänge lokal in '+file('access.json')+' · nur server.json und internal gehören auf den Server.')
