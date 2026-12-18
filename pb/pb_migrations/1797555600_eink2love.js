// All built-in API rules stay locked. Only the local service route uses these records.
migrate((app)=>{
 const text=(name,max=128)=>({name,type:'text',max})
 const num=name=>({name,type:'number',onlyInt:true})
 function collection(name,fields,indexes=[]){
   const c=new Collection({name,type:'base',fields,indexes})
   app.save(c)
   return c
 }
 const people=collection('love_people',[text('person'),text('settings',2000),text('calendar',4096),
    num('seen'),num('battery'),text('power'),text('firmware'),text('ack'),text('hash'),num('wait')],
    ['CREATE UNIQUE INDEX one_person ON love_people(person)'])
 const {sender,recipient}=require(__hooks+'/profile.json')
 for(const person of [sender,recipient]){
   const r=new Record(people); r.set('person',person);r.set('battery',-1);app.save(r)
 }
 const gift=collection('love_gift',[num('phase'),text('first'),text('reply')])
 app.save(new Record(gift))
 collection('love_sessions',[text('digest'),text('person'),num('expires')],
  ['CREATE UNIQUE INDEX session_digest ON love_sessions(digest)'])
 collection('love_pictures',[text('data',570000)])
 collection('love_entries',[text('author'),text('kind'),text('picture'),text('title'),
   num('due'),num('createdAt'),num('shown'),num('version'),text('request'),text('fingerprint'),
   {type:'bool',name:'planned'}],[
    'CREATE UNIQUE INDEX unique_submit ON love_entries(author,request)',
    'CREATE INDEX by_date ON love_entries(kind,author,due)'
   ])
},()=>{throw new Error('Für einen Rückfall den gesicherten Datenbestand wiederherstellen.')})
