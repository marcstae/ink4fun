import {readFileSync,mkdirSync,existsSync} from 'node:fs'
import {spawn} from 'node:child_process'
import path from 'node:path'
const dir=process.env.LOVE_DIR||'.private'
const pb=process.env.POCKETBASE_BIN||(existsSync('.private/pocketbase')?'.private/pocketbase':'pocketbase')
const address=process.env.PB_BIND||'127.0.0.1:8240'
if(!/^127\.0\.0\.1:\d+$/.test(address)) throw new Error('PocketBase lokal nur auf Loopback starten.')
const cfg=JSON.parse(readFileSync(path.join(dir,'server.json'),'utf8'))
const data=path.resolve(dir,'pb_data')
mkdirSync(data,{recursive:true,mode:0o700})
const child=spawn(pb,['serve','--http='+address,'--dir='+data,'--automigrate=false',
 '--hooksWatch='+(process.env.PB_HOOKS_WATCH!=='0'),
 '--migrationsDir='+path.resolve('pb/pb_migrations'),'--hooksDir='+path.resolve('pb/pb_hooks')],
 {env:{...process.env,LOVE_INTERNAL:cfg.internal},stdio:['ignore','pipe','pipe']})
// PocketBase prints its first superuser link on boot. Never relay that link into logs.
function log(b){ for (const line of b.toString().split('\n')) if(/error|failed|started at/i.test(line)&&!line.includes('token')) console.info(line.slice(0,220)) }
child.stdout.on('data',log);child.stderr.on('data',log)
child.on('exit',code=>process.exit(code??1))
for(const sig of ['SIGINT','SIGTERM']) process.on(sig,()=>child.kill(sig))
