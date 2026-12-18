// Back up this pair first. Clearing the post requires an explicit expected count.
import assert from 'node:assert/strict'
import {readFileSync,statSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'

const {sender,recipient}=JSON.parse(readFileSync('pb/pb_hooks/profile.json','utf8'))
const file=process.argv[2]
assert.ok(file&&process.argv[3]==='--restart-intro','Pfad zur PocketBase data.db und --restart-intro angeben.')
const option=process.argv[4]
assert.ok(process.argv.length===4||process.argv.length===5&&/^--(clear-post|keep-planned)=\d+$/.test(option),'Optional --clear-post=ANZAHL oder --keep-planned=ANZAHL angeben.')
assert.ok(statSync(file).isFile())
const db=new DatabaseSync(file,{timeout:5000})
try{
 db.exec('BEGIN IMMEDIATE')
 assert.deepEqual(db.prepare('SELECT person FROM love_people ORDER BY person').all().map(r=>r.person),[recipient,sender].sort())
 assert.equal(db.prepare('SELECT count(*) n FROM love_gift').get().n,1)
 const future=db.prepare("SELECT count(*) n FROM love_entries WHERE kind='post' AND due>?").get(Date.now()).n
 const keeping=option?.startsWith('--keep-planned=')
 assert.equal(future,keeping?Number(option.split('=')[1]):0,'Anzahl geplanter Karten prüfen. Sie warten während der Einführung.')
 const result=db.prepare("UPDATE love_gift SET phase=0,first='',reply='' WHERE phase=4").run()
 assert.equal(result.changes,1,'Die Einführung läuft bereits.')
 if(option?.startsWith('--clear-post=')){
  const pictures=db.prepare("DELETE FROM love_entries WHERE kind='post' RETURNING picture").all()
  assert.equal(pictures.length,Number(option.split('=')[1]),'Die Anzahl Karten hat sich geändert.')
  const remove=db.prepare('DELETE FROM love_pictures WHERE id=? AND NOT EXISTS (SELECT 1 FROM love_entries WHERE picture=?)')
  for(const {picture} of pictures)remove.run(picture,picture)
 }
 db.exec('COMMIT')
 console.log('Die nächste Abfrage liefert die weisse Seite und das Startbild.')
}catch(error){
 if(db.isTransaction)db.exec('ROLLBACK')
 throw error
}finally{db.close()}
