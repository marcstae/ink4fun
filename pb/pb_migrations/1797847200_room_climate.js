migrate(app=>{
 const devices=app.findCollectionByNameOrId('love_people')
 // Leave room for the new preference even if an old configuration used all 2000 characters.
 devices.fields.getByName('settings').max=2400
 devices.fields.add(new TextField({name:'climate',max:160}))
 app.save(devices)
},app=>{
 const devices=app.findCollectionByNameOrId('love_people')
 devices.fields.removeByName('climate')
 app.save(devices)
})
