migrate(app=>{
 const sessions=app.findCollectionByNameOrId('love_sessions')
 sessions.fields.add(new TextField({name:'key',max:64}))
 app.save(sessions)
 // PocketBase creates this collection with open registration. ink4fun never uses it.
 const users=app.findCollectionByNameOrId('users')
 for(const rule of ['listRule','viewRule','createRule','updateRule','deleteRule','authRule'])users[rule]=null
 app.save(users)
},app=>{
 const sessions=app.findCollectionByNameOrId('love_sessions')
 sessions.fields.removeByName('key')
 app.save(sessions)
})
