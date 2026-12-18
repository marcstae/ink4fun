migrate(app=>{
 const devices=app.findCollectionByNameOrId('love_people')
 devices.fields.add(new TextField({name:'batteryLog',max:26000}))
 app.save(devices)
},app=>{
 const devices=app.findCollectionByNameOrId('love_people')
 devices.fields.removeByName('batteryLog')
 app.save(devices)
})
