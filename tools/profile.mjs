import {constants,copyFileSync,existsSync,readFileSync} from 'node:fs'

// This profile is also used by the PWA. Credentials belong in LOVE_DIR only.
const hooks=new URL('../pb/pb_hooks/',import.meta.url)
const file=new URL('profile.json',hooks)
if(!existsSync(file))copyFileSync(new URL('profile.example.json',hooks),file,constants.COPYFILE_EXCL)
// Number 24 is the greeting. The file names have two digits.
const {sender,recipient,library,otaHost,stickers,defaults}=JSON.parse(readFileSync(file,'utf8'))
if(sender===recipient||![sender,recipient].every(id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,23}$/.test(id))||
   !['starter','bibliothek'].includes(library)||!/^[a-z0-9.-]+$/.test(otaHost)||
   !Array.isArray(stickers)||stickers.length<24||stickers.length>99||!defaults?.location)
 throw new Error('Profil prüfen. Beide Kontonamen müssen verschieden sein.')
export {sender,recipient}
