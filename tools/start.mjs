import {cpSync,existsSync} from 'node:fs'
import path from 'node:path'
const dir=path.resolve(process.env.LOVE_DIR||'.private')
if(!existsSync(dir+'/server.json'))throw new Error('Bitte zuerst npm run setup ausführen.')
if(!existsSync('.next/standalone/server.js'))throw new Error('Bitte zuerst npm run build ausführen.')
for(const source of ['public','.next/static'])cpSync(source,'.next/standalone/'+source,{recursive:true})
process.env.LOVE_DIR=dir
process.env.HOSTNAME='127.0.0.1'
process.env.PORT=process.env.PORT||'3240'
process.env.NEXT_TELEMETRY_DISABLED='1'
await import('../.next/standalone/server.js')
