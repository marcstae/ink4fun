import {test} from 'node:test'
import assert from 'node:assert/strict'
import {calendarLink,readAgenda} from '../src/server/calendar.ts'
import {agenda} from '../src/server/agenda.mjs'
const cal=items=>['BEGIN:VCALENDAR','VERSION:2.0',...items.flatMap(text=>['BEGIN:VEVENT',...text.split('|'),'END:VEVENT']),'END:VCALENDAR'].join('\r\n')
const now=Date.parse('2026-12-24T07:00Z')
const data=cal([
 'UID:old|DTSTART;VALUE=DATE:20261223|DTEND;VALUE=DATE:20261224|SUMMARY:Vorbei',
 'UID:next|DTSTART:20261224T080000Z|DTEND:20261224T090000Z|SUMMARY:Zürich',
 'UID:tomorrow|DTSTART;VALUE=DATE:20261225|DTEND;VALUE=DATE:20261226|SUMMARY:Ganzer Tag',
 'UID:later|DTSTART:20261226T070000Z|SUMMARY:Später'
])
test('iCloud published links with no arbitrary endpoints',()=>{
 const valid='p19-caldav.icloud.com/published/2/abcdefghijklmno_999'
 assert.equal(calendarLink('webcal://'+valid),'https://'+valid)
 for(const bad of ['http://'+valid,'https://user@'+valid,'https://'+valid+'?private','https://'+valid.replace('.com/','.com.invalid/'),'https://localhost/calendar.ics'])assert.throws(()=>calendarLink(bad))
})
test('UTC to Zurich, exclusive all-day end, filtering and private labels in the worker',async()=>{
 const slots=await readAgenda(data,now,false)
 assert.deepEqual(slots.map(s=>[s.day,s.time,s.title]),[['Heute','09:00','Zürich'],['Morgen','Ganztags','Ganzer Tag'],['Sa 26.12.','08:00','Später']])
 assert.ok(agenda(data,now,true).every(s=>s.title==='Belegt'))
})
test('daily series handles cancelled, moved and excluded occurrences',()=>{
 const repeating='UID:event|DTSTART;TZID=Europe/Zurich:20261220T093000|DTEND;TZID=Europe/Zurich:20261220T100000|RRULE:FREQ=DAILY;COUNT=8|SUMMARY:Kaffee'
 const change='UID:event|RECURRENCE-ID;TZID=Europe/Zurich:20261224T093000|DTSTART;TZID=Europe/Zurich:20261224T133000|DTEND;TZID=Europe/Zurich:20261224T140000|SUMMARY:Später'
 const cancel='UID:event|RECURRENCE-ID;TZID=Europe/Zurich:20261225T093000|DTSTART;TZID=Europe/Zurich:20261225T093000|STATUS:CANCELLED'
 const slots=agenda(cal([repeating,change,cancel]),now,false)
 assert.deepEqual(slots.map(s=>[s.time,s.title]),[['13:30','Später'],['09:30','Kaffee'],['09:30','Kaffee']])
 assert.deepEqual(agenda(cal([repeating+'|EXDATE;TZID=Europe/Zurich:20261224T093000']),now,false).map(s=>s.day),['Morgen','Sa 26.12.','So 27.12.'])
})
test('skip empty days, preserve ongoing events and mask private titles with no 30-day horizon',()=>{
 const slots=agenda(cal([
  'UID:overnight|DTSTART:20261223T200000Z|DTEND:20261224T090000Z|SUMMARY:Fahrt',
  'UID:private|DTSTART:20270105T080000Z|CLASS:PRIVATE|SUMMARY:Arzt',
  'UID:later|DTSTART:20270123T213000Z|SUMMARY:Abendessen',
  'UID:outside|DTSTART;VALUE=DATE:20270124|SUMMARY:Später'
 ]),now,false)
 assert.deepEqual(slots.map(s=>[s.day,s.time,s.title]),[['Heute','Jetzt','Fahrt'],['Di 05.01.27','09:00','Belegt'],['Sa 23.01.27','22:30','Abendessen'],['So 24.01.27','Ganztags','Später']])
})
test('Google calendar accepts public and secret iCal URLs only on the correct host and path',()=>{
 const root='https://calendar.google.com/calendar/ical/'
 const address=root+'de.ch%23holiday%40group.v.calendar.google.com/'
 const privateUrl=root+'demo%40example.org/private-'+'a'.repeat(32)+'/basic.ics'
 for(const link of [address+'public/basic.ics',privateUrl])assert.equal(calendarLink(link),link)
 for(const link of [address+'public/bad.ics',address+'public/basic.ics?query',root+'..%2f/public/basic.ics',privateUrl.replace('.google.com','.google.com.example.org'),privateUrl.replace('https','http')]){
  assert.throws(()=>calendarLink(link))
 }
})
test('far-away yearly events and recurring exceptions are bounded by count, not a month',()=>{
 const slots=agenda(cal(['UID:yearly|DTSTART;VALUE=DATE:20291108|RRULE:FREQ=YEARLY|SUMMARY:Reise']),now,false)
 assert.equal(slots[0].start,'2029-11-08T00:00')
 assert.equal(slots.length,32)
 assert.equal(slots[1].start,'2030-11-08T00:00')
})
test('only the collection kind is retained in anonymous mode, never for private events',()=>{
 const slots=agenda(cal(['UID:paper|DTSTART;VALUE=DATE:20261225|SUMMARY:Altpapier vor dem Haus',
  'UID:secret|CLASS:PRIVATE|DTSTART;VALUE=DATE:20261225|SUMMARY:Karton']),now,true)
 assert.deepEqual(slots.map(v=>[v.title,v.collection]),[['Belegt','Altpapier'],['Belegt',undefined]])
})
