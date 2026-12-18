migrate(app=>{
 const pictures=app.findCollectionByNameOrId('love_pictures')
 pictures.fields.add(new TextField({name:'sticker',max:5600000}))
 app.save(pictures)
},()=>{throw new Error('Die Originale der hochgeladenen Sticker in der Sicherung behalten.')})
