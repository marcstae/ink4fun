import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaults} from '../src/lib/model.ts'
import {cached} from '../src/server/feed.ts'
import {priceFrom,averageFrom,compareFuel} from '../src/server/fuel.ts'
import {riskFrom,skiFrom} from '../src/server/regions.ts'
import {nextFrom,votesFrom} from '../src/server/votes.ts'
import {warningsFrom} from '../src/server/warnings.ts'
import {nasaFrom} from '../src/server/daily.ts'

const day='2026-12-18'
const now=Date.parse(day+'T12:00Z')
test('fuel uses the newest known 95 price and subtracts the round trip exactly once',()=>{
 const price=priceFrom('Diesel: 1.95 Fr./L <b>Bleifrei 95:</b> 1,665 Fr. / L')
 const rows='Datum Bleifrei 95 Bleifrei 98 Diesel 17.12.2026 1.76 1.89 1.92 03.11.2026 1.80 1.95 1.97 19.12.2026 1.68 1.80 2.00'
 const avg=averageFrom(rows,day)
 assert.deepEqual(avg,{price:1.76,date:'2026-12-17'})
 assert.deepEqual(compareFuel(price,avg.price,{detourKm:10,consumption:7,fillLitres:40}),{net:2.63,litres:13})
 assert.deepEqual(compareFuel(price,price,{...defaults,detourKm:0}),{net:0,litres:null})
 assert.ok(compareFuel(1.84,1.79,defaults).net<0)
 assert.throws(()=>averageFrom(rows,'2027-02-22'))
 assert.throws(()=>priceFrom('Bleifrei 98: 1.66 Fr./L'))
})
test('no stale, future or foreign avalanche report or invalid lift totals',()=>{
 const report={validTime:{startTime:'2026-12-18T07:00Z',endTime:'2026-12-18T16:00Z'},publicationTime:'2026-12-18T05:00Z',
  regions:[{name:'Davos',regionID:'CH-5123'}],dangerRatings:[{mainValue:'considerable',customData:{CH:{subdivision:'minus'}},validTimePeriod:'all_day'}]}
 const risk=(id,t)=>riskFrom([report],id,t)
 assert.deepEqual(risk('5123',now).ratings,['3− · Erheblich'])
 assert.equal(risk('5124',now),undefined)
 assert.equal(risk('5123',Date.parse(report.validTime.endTime)),undefined)
 assert.equal(risk('5123',now-6*3600000),undefined)
 const newer={...report,publicationTime:'2026-12-18T10:00Z',dangerRatings:[{mainValue:'moderate',validTimePeriod:'earlier'},{mainValue:'high',validTimePeriod:'later'}]}
 assert.deepEqual(riskFrom([report,newer],'5123',now).ratings,['Früh · 2 · Mässig','Spät · 4 · Gross'])
 assert.throws(()=>riskFrom([{...report,dangerRatings:[{mainValue:'bogus'}]}],'5123',now))
 const reportHtml='<h1>Schneebericht Engelberg</h1>Letzte Aktualisierung: 18.12.2026, 08:15 Anlagen (heute offen / total) 9 / 30 Pisten (heute offen / total) 22 / 60 km'
 assert.deepEqual(skiFrom(reportHtml,day),{title:'Engelberg',open:9,total:30,runs:'22/60 km',time:'08:15'})
 assert.throws(()=>skiFrom(reportHtml,'2026-12-19'))
 assert.throws(()=>skiFrom(reportHtml.replace('9 /','31 /'),day))
})
test('MeteoAlarm needs an active public warning covering the weather position',()=>{
 const fields={status:'Actual',scope:'Public',message_type:'Alert',onset:'2026-12-18T10:00Z',expires:'2026-12-18T13:00Z',
  severity:'Moderate',polygon:'47,8 47,9 48,9 48,8 47,8',event:'Gale force wind'}
 const xml=patch=>'<entry>'+Object.entries({...fields,...patch}).map(([k,v])=>'<cap:'+k+'>'+v+'</cap:'+k+'>').join('')+'</entry>'
 const info=warningsFrom(xml({})+xml({severity:'Severe',event:'Snowfall'}),defaults,now)
 assert.deepEqual(info.map(w=>w.event),['Schneefall','Sturmwind'])
 for(const patch of [{status:'Test'},{scope:'Private'},{message_type:'Cancel'},{severity:'Unknown'},{polygon:'0,0 0,1 1,1 0,0'},{expires:'2026-12-18T12:00Z'},{onset:'2026-12-18T12:01Z'}]){
  assert.deepEqual(warningsFrom(xml(patch),defaults,now),[])
 }
})
test('ballots stay in their chosen jurisdiction and never substitute cantonal figures for missing town data',()=>{
 const result=n=>({jaStimmenInProzent:n,gebietAusgezaehlt:true})
 const ballot={geoLevelnummer:19,geoLevelname:'Aargau',resultat:result(61),gemeinden:[{geoLevelnummer:'4021',geoLevelname:'Baden',resultat:result(58)}],
  vorlagenTitel:[{langKey:'de',text:'Kantonale Vorlage'}]}
 const federal={abstimmtag:'20261129',schweiz:{vorlagen:[{resultat:result(51),vorlagenTitel:[{langKey:'de',text:'Bundesvorlage'}],kantone:[ballot]}]}}
 const region={abstimmtag:'20261129',kantone:[{geoLevelnummer:'19',vorlagen:[ballot]}]}
 const town={...defaults,level:'town',canton:'AG',town:'Baden',townId:'4021'}
 const votes=s=>votesFrom(s,day,federal,region)
 assert.equal(votes(defaults).items[0].yes,51)
 assert.equal(votes({...town,level:'canton'}).items[0].yes,61)
 assert.equal(votes(town).items[0].yes,58)
 assert.equal(votes(town).scope,'Baden · Kanton')
 assert.equal(votesFrom(town,day,federal).scope,'Baden · Bund')
 assert.equal(votes({...town,townId:'1'}),undefined)
 assert.equal(votesFrom(town,'2026-10-01',federal),undefined)
 assert.equal(votesFrom(town,'2027-09-01',federal),undefined)
 const info='<h3>Volksabstimmung vom 28. Februar 2027</h3><p>Testtexte zum Termin</p>'
 assert.deepEqual(nextFrom(info,day),{date:'2027-02-28',title:'Testtexte zum Termin'})
 const ballotList=info.replace('Testtexte zum Termin','Die Schweiz stimmt über 3 Vorlagen ab: das Gesetz A, die Initiative B und der Plan C.')
 assert.deepEqual(nextFrom(ballotList,day).topics,['Gesetz A','Initiative B','Plan C'])
 assert.equal(nextFrom(ballotList.replace('3 Vorlagen','4 Vorlagen'),day).topics,undefined)
 assert.equal(nextFrom(info,'2027-03-01'),undefined)
})
test('NASA images only from the media host, including video days and US date rollover',()=>{
 const sample=tag=>'smd-embed-post__heading<h2>Stars &amp; Dust</h2>'+tag+'<th>Date:</th><td>December 17, 2026</td><th>Credit:</th><td>Observatory</td></table>'
 const photo=url=>sample('<img src="'+url+'">')
 const src='https://assets.science.nasa.gov/2026/12/example.jpg'
 assert.deepEqual(nasaFrom(photo(src),day),{title:'Stars & Dust',date:'2026-12-17',credit:'Observatory',link:'https://science.nasa.gov/apod/',src,video:false})
 assert.ok(nasaFrom(sample('<iframe></iframe>'),day).video)
 assert.throws(()=>nasaFrom(photo(src),'2026-12-19'))
 assert.throws(()=>nasaFrom(photo(src.replace('.gov/','.gov.invalid/')),day))
 assert.throws(()=>nasaFrom(photo(src.replace('.jpg','.svg')),day))
})
test('coalesce requests for the same feed and stop serving it beyond the grace period',async()=>{
 let counts=0
 const ask=t=>cached('testing',t,5,10,async()=>{if(counts++>0)throw Error('Offline');return 'OK'})
 assert.deepEqual(await Promise.all([ask(now),ask(now)]),['OK','OK'])
 assert.equal(counts,1)
 assert.equal(await ask(now+6*60000),'OK')
 assert.equal(await ask(now+11*60000),undefined)
})
