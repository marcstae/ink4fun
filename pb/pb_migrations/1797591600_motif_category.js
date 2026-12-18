migrate(app=>{
 const entries=app.findCollectionByNameOrId('love_entries')
 entries.fields.add(new TextField({name:'category',max:36}))
 app.save(entries)
},app=>{
 const entries=app.findCollectionByNameOrId('love_entries')
 entries.fields.removeByName('category')
 app.save(entries)
})
