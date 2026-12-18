import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaults} from '../src/lib/model.ts'
import {agenda} from '../src/server/agenda.mjs'
import {boardFrom,newsFrom,sources} from '../src/server/sources.ts'
import {averageFrom,compareFuel,fuelAt} from '../src/server/fuel.ts'
import {nextFrom,votesAt,votesFrom} from '../src/server/votes.ts'

const now=Date.parse('2027-03-27T08:00Z')
const calendar=(...events)=>['BEGIN:VCALENDAR','VERSION:2.0',...events.flatMap(e=>['BEGIN:VEVENT',...e.split('|'),'END:VEVENT']),'END:VCALENDAR'].join('\r\n')

test('private series stay masked when rescheduled across the Zurich spring clock change',()=>{
 const data=calendar(
  'UID:a|CLASS:PRIVATE|DTSTART:20270327T120000Z|RRULE:FREQ=DAILY;COUNT=3|SUMMARY:Privat',
  'UID:a|RECURRENCE-ID:20270329T120000Z|DTSTART:20270329T150000Z|SUMMARY:Verschoben',
  'UID:b|CLASS:confidential|DTSTART:20270327T150000Z|SUMMARY:Vertraulich',
  'UID:c|STATUS:cancelled|DTSTART:20270327T160000Z|SUMMARY:Abgesagt')
 const slots=agenda(data,now,false)
 assert.deepEqual(slots.map(s=>s.time),['13:00','16:00','14:00','17:00'])
 assert.ok(slots.every(s=>s.title==='Belegt'))
})
test('the repeated Zurich hour keeps ongoing and upcoming UTC events in order',()=>{
 const data=calendar('UID:a|DTSTART:20271031T004500Z|DTEND:20271031T011500Z|SUMMARY:Fahrt',
  'UID:b|DTSTART:20271031T012000Z|DTEND:20271031T014000Z|SUMMARY:Ankunft')
 const slots=agenda(data,Date.parse('2027-10-31T00:50Z'),false)
 assert.deepEqual(slots.map(s=>[s.title,s.time]),[['Fahrt','Jetzt'],['Ankunft','02:20']])
})
test('departures use actual departure order and skip malformed rows without losing valid neighbours',()=>{
 const trip=(to,minutes,delay)=>({category:'S',number:'7',to,stop:{departureTimestamp:now/1000+minutes*60,delay}})
 const late=trip('Bern',-4,null)
 late.stop.prognosis={departure:'2027-03-27T09:08:00+01:00',platform:'4'}
 const {rows}=boardFrom({stationboard:[late,null,trip(' ',1,0),trip('Zug',1,'?'),trip('Basel',2,99999),trip('Thun',3,null)]},now)
 assert.deepEqual(rows.map(r=>[r.to,r.delay,r.platform]),[['Thun',0,''],['Bern',12,'4']])
})
test('SRF skips future stories and preserves valid Unicode and the full article URL',()=>{
 const link='https://www.srf.ch/news/schweiz/'+'beitrag-'.repeat(32)+'ende'
 const item=(title,time)=>'<item><title><![CDATA['+title+']]></title><link>'+link+'</link><pubDate>'+new Date(time).toUTCString()+'</pubDate></item>'
 const story=newsFrom(item('Zukunft',now+360000)+item('A'.repeat(249)+'🚆 Fahrt',now),now)
 assert.equal(story.date,now)
 assert.ok(story.title.startsWith('A'.repeat(249))&&story.title.isWellFormed())
 assert.equal(story.link,link)
})
test('SRF stories expire after 72 hours even inside the feed cache',async t=>{
 const posted=new Date(now-72*3600000+60000).toUTCString()
 t.mock.method(globalThis,'fetch',async()=>new Response('<item><title>Archiv</title><link>https://www.srf.ch/news</link><pubDate>'+posted+'</pubDate></item>'))
 const read=async time=>(await sources({...defaults,news:true},'',time)).news
 assert.equal((await read(now)).title,'Archiv')
 assert.equal(await read(now+60000),undefined)
})
test('only valid fuel dates count and half a cent rounds symmetrically for a full tank',()=>{
 const table='Datum Bleifrei 95 Bleifrei 98 Diesel 28.02.2027 1,76 1.80 1.90 31.02.2027 1.55 1.60 1.80'
 assert.deepEqual(averageFrom(table,'2027-03-05'),{date:'2027-02-28',price:1.76})
 const tank={detourKm:0,consumption:7,fillLitres:35}
 assert.deepEqual(compareFuel(1.665,1.76,tank),{net:3.33,litres:0})
 assert.deepEqual(compareFuel(1.76,1.665,tank),{net:-3.33,litres:null})
 assert.equal(compareFuel(1.75,1.79,{...tank,detourKm:22.5,consumption:5.6}).net,-.81)
})
test('a missing TCS price keeps the station price without invented savings',async t=>{
 t.mock.method(globalThis,'fetch',async url=>new Response(url.includes('villoel.ch')?'Bleifrei 95: 1.665 Fr./L':'Keine Preise'))
 const fuel=await fuelAt(now,{...defaults,compare:true})
 assert.equal(fuel.price,1.665)
 assert.equal(fuel.comparison,undefined)
})
test('the next vote is the nearest valid upcoming card regardless of page order',()=>{
 const card=date=>'<h3>Volksabstimmung vom '+date+'</h3><p>Vorlage</p>'
 const html='<h3>Volksabstimmung vom 3. Januar 2027</h3>'+['29. November 2026','31. Februar 2027','13. Juni 2027','7. März 2027'].map(card).join('')
 assert.deepEqual(nextFrom(html,'2026-12-18'),{date:'2027-03-07',title:'Vorlage'})
})
test('the VoteInfo index skips broken and future resources before fetching a result',async t=>{
 const report=date=>'https://ogd-static.voteinfo-app.ch/v1/ogd/sd-t-17-02-'+date+'-eidgAbstimmung.json'
 const resources=[null,{url:report('20270401')},{url:report('20270231')},{url:report('20270228')}]
 const requested=[]
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('ckan.opendata.swiss'))return Response.json({result:{resources}})
  if(url.includes('admin.ch'))return new Response('')
  requested.push(url)
  return Response.json({abstimmtag:'20270228',schweiz:{vorlagen:[{vorlagenTitel:[{langKey:'de',text:'Vorlage'}]}]}})
 })
 assert.equal((await votesAt(defaults,now)).date,'2027-02-28')
 assert.deepEqual(requested,[report('20270228')])
})
test('votes keep real 0 and 100 percent and distinguish missing figures from zero',()=>{
 const ballot=yes=>({vorlagenTitel:[{langKey:'de',text:null},{langKey:'it',text:'Titolo'}],resultat:{jaStimmenInProzent:yes,gebietAusgezaehlt:true}})
 const schweiz={vorlagen:[{},...[0,100,null,'0',-1,101].map(ballot)]}
 const votes=abstimmtag=>votesFrom(defaults,'2027-03-05',{abstimmtag,schweiz})
 assert.equal(votes('20270231'),undefined)
 const {items}=votes('20270228')
 assert.equal(items[0].title,'Titolo')
 assert.deepEqual(items.map(i=>i.yes),[0,100,undefined,undefined,undefined,undefined])
})
