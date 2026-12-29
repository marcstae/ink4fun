migrate(app=>{
 const people=app.findCollectionByNameOrId('love_people')
 people.fields.getByName('settings').max=2600
 people.fields.add(new TextField({name:'sport',max:24000}))
 app.save(people)
},app=>{
 const people=app.findCollectionByNameOrId('love_people')
 people.fields.removeByName('sport')
 app.save(people)
})
