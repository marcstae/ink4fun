import {readFileSync,renameSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {calendarLink} from '../src/server/calendar.ts'
import {config,lockCalendar} from '../src/server/security.ts'

const file=join(process.env.LOVE_DIR||'.private','server.json')
const settings=config()
if(process.argv.length===3&&process.argv[2]==='--remove')delete settings.sharedCalendar
else{
 if(process.argv.length!==2||process.stdin.isTTY)throw new Error('Den Freigabelink über die Standardeingabe übergeben.')
 const link=calendarLink(readFileSync(0,'utf8').trim())
 if(!link)throw new Error('Kein Link angegeben. Zum Entfernen --remove verwenden.')
 settings.sharedCalendar=lockCalendar(link)
}
writeFileSync(file+'.new',JSON.stringify(settings,null,2)+'\n',{mode:0o600,flag:'wx'})
renameSync(file+'.new',file)
console.log('Kalenderkonfiguration aktualisiert. Die Web-App neu starten.')
