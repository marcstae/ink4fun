migrate(app=>{
 const devices=app.findCollectionByNameOrId('love_people')
 devices.fields.add(new BoolField({name:'widgetsHidden'}))
 app.save(devices)
},app=>{
 const devices=app.findCollectionByNameOrId('love_people')
 devices.fields.removeByName('widgetsHidden')
 app.save(devices)
})
