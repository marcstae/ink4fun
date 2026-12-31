import assert from 'node:assert/strict'
import sharp from 'sharp'
import {sender} from '../src/lib/model.ts'
import {block,valid,widths} from '../src/lib/panel.ts'
import {button,launch,signIn,line,eventually,snap} from './web-client.mjs'

const engine=process.env.ENGINE||'chromium'
const browser=await launch(engine)
const page=await signIn(browser,sender,402,874,{isMobile:true,serviceWorkers:'block'})
const dialog=page.locator('dialog[open]'),base=page.locator('.paper canvas').first()
const tap=name=>button(page,name).tap()
const add='Weiteres Foto hinzufügen',crop='Foto zuschneiden',next='Nächstes Foto'
const ready=()=>eventually(()=>button(page,'Senden').isEnabled())
const current=()=>button(page,next).textContent()
const photo=(width,height,background)=>sharp({create:{width,height,channels:3,background}})
const red={name:'rot.png',mimeType:'image/png',buffer:await photo(240,320,'#c03932').png().toBuffer()}
const split={name:'zwei.png',mimeType:'image/png',buffer:await photo(400,240,'#284fb6')
 .composite([{input:await photo(200,240,'#ffd526').png().toBuffer(),left:200,top:0}]).png().toBuffer()}
async function pick(name,file){
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),tap(name)])
 await picker.setFiles(file)
}
async function colours(canvas=base){
 return canvas.evaluate(c=>[.25,.68,.82].map(x=>{
  const [r,g,b]=c.getContext('2d').getImageData(c.width*x,c.height/2,1,1).data
  return Math.min(r,g,b)>230?'white':b>r?'blue':g>r*.7?'yellow':'red'
 }))
}
async function drag(handle,dx,dy){
 const b=await button(dialog,handle).boundingBox(),area=await dialog.locator('canvas').boundingBox()
 const x=b.x+b.width/2,y=b.y+b.height/2
 await page.mouse.move(x,y);await page.mouse.down()
 await page.mouse.move(x+dx*area.width,y+dy*area.height,{steps:8});await page.mouse.up()
}
try{
 await base.waitFor()
 await page.evaluate(()=>{
  for(const sheet of document.styleSheets)for(const rule of sheet.cssRules)
   if(rule.media?.mediaText.includes('display-mode'))rule.media.mediaText='(orientation: portrait)'
 })
 await pick('Foto hinzufügen',red);await ready()
 await line(page,[[400,240],[200,240]])
 const one=['red','white','white'],two=['red','blue','yellow'],trimmed=['red','blue','blue']
 assert.deepEqual(await colours(),one)
 await pick(add,[])
 await pick(add,{...red,buffer:Buffer.from('not a photo')})
 await page.getByRole('alert').waitFor()
 assert.deepEqual(await colours(),one)
 await pick(add,split);await button(page,next).waitFor();await ready()
 assert.equal(await current(),'2/2')
 assert.deepEqual(await colours(),two)
 await tap('Rückgängig');assert.deepEqual(await colours(),one)
 await tap('Wiederholen');await ready();assert.deepEqual(await colours(),two)
 await tap('Füllen');await tap(next)
 await line(page,[[200,240],[150,240]])
 assert.equal(await current(),'1/2','the covered photo stays selected when dragged')
 await tap('Rückgängig');await tap('Rückgängig')
 assert.deepEqual(await colours(),two)
 await tap(next)
 const slider=page.getByLabel('Bildgrösse',{exact:true})
 const range=await slider.boundingBox(),y=range.y+range.height/2
 await page.mouse.move(range.x+range.width*.15,y);await page.mouse.down()
 await page.mouse.move(range.x+range.width*.68,y,{steps:10})
 assert.ok(Number(await slider.inputValue())>2)
 await page.mouse.up()
 await tap('Rückgängig')
 assert.equal(Number(await slider.inputValue()),.5,'one undo for the whole slider drag')
 assert.deepEqual(await colours(),two)
 await slider.press('ArrowRight')
 assert.equal(Number(await slider.inputValue()),.51)
 await tap('Rückgängig')
 for(const [width,height,top,bottom,side=0] of [[320,568,0,0],[568,320,0,0],[375,667,20,0],[667,375,0,0],[874,402,0,21,62],[390,844,47,34],[440,956,62,34],[402,874,62,34]]){
  await page.setViewportSize({width,height})
  await page.evaluate(([top,bottom,side])=>{
   document.documentElement.style.setProperty('--safe-top',top+'px')
   document.documentElement.style.setProperty('--safe-bottom',bottom+'px')
   document.querySelector('.app').style.paddingInline=side+'px'
  },[top,bottom,side])
  await eventually(()=>page.locator('.viewport').evaluate(v=>{
   const paper=v.querySelector('.paper')
   return Math.abs(paper.clientWidth-Math.min(v.clientWidth,v.clientHeight*5/3))<1
  }))
  await snap(page,engine+'-photos-'+width)
  for(const label of [add,crop,next,'Foto entfernen','Fertig']){
   assert.ok(await button(page,label).evaluate(b=>{
    const r=b.getBoundingClientRect()
    return r.width>=44&&r.height>=44&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b
   }),label+' bei '+width+' px')
  }
  await tap(crop)
  await snap(page,engine+'-crop-'+width)
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.scrollHeight<=d.clientHeight+1),'Zuschnitt bei '+width+' px')
  await tap('Abbrechen')
 }
 if(engine==='chromium'){
  const cdp=await page.context().newCDPSession(page)
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  const frame=page.locator('.photo-frame'),rect=await frame.boundingBox()
  const finger=(dx,id)=>({x:rect.x+rect.width/2+dx,y:rect.y+rect.height/2,id})
  for(const end of ['touchCancel','touchEnd']){
   await touch('touchStart',finger(-23,1),finger(23,2))
   await touch('touchMove',finger(-42,1),finger(42,2))
   await eventually(async()=>(await frame.boundingBox()).width>rect.width*1.7)
   await touch(end)
   if(end==='touchEnd')await tap('Rückgängig')
   await eventually(async()=>Math.abs((await frame.boundingBox()).width-rect.width)<1)
   assert.deepEqual(await colours(),two)
  }
  await tap(crop)
  const corner=await button(dialog,'Ecke oben links').boundingBox()
  const point={x:corner.x+22,y:corner.y+22,id:1}
  await touch('touchStart',point);await touch('touchMove',{...point,x:point.x+60})
  const reset=button(dialog,'Ganzes Foto')
  await eventually(()=>reset.isEnabled())
  await touch('touchCancel')
  await eventually(()=>reset.isDisabled())
  await tap('Abbrechen')
 }
 await tap(crop)
 await drag('Unterer Rand',.2,-.3)
 assert.match(await dialog.locator('small').innerText(),/^400 × 1[67]\d px$/)
 await tap('Ganzes Foto')
 await button(dialog,'Ecke oben links').press('Shift+ArrowRight')
 assert.equal(await dialog.locator('small').innerText(),'390 × 240 px')
 await tap('Ganzes Foto')
 await drag('Ecke oben rechts',-.55,0)
 await tap('Abbrechen');assert.deepEqual(await colours(),two)
 await tap(crop)
 await drag('Ecke oben rechts',-.55,0)
 await snap(page,engine+'-photo-crop')
 await tap('Übernehmen');assert.deepEqual(await colours(),trimmed)
 await tap('Rückgängig');assert.deepEqual(await colours(),two)
 await tap('Wiederholen');assert.deepEqual(await colours(),trimmed)
 await tap('Foto drehen');await tap(crop)
 await drag('Ausschnitt verschieben',0,1)
 await tap('Übernehmen')
 assert.deepEqual(await colours(),['red','yellow','yellow'])
 await tap('Rückgängig');await tap('Rückgängig')
 await tap(crop);await tap('Ganzes Foto');await tap('Übernehmen')
 assert.deepEqual(await colours(),two)
 await tap('Rückgängig')
 await line(page,[[200,240],[180,240]])
 assert.equal(await current(),'1/2')
 await tap(next);assert.equal(await current(),'2/2')
 await tap('Weitere Optionen');await pick('Bild ersetzen',red)
 await dialog.waitFor({state:'hidden'});await ready()
 assert.deepEqual(await colours(),['red','red','red'])
 await tap('Rückgängig');await ready()
 assert.deepEqual(await colours(),trimmed)
 await pick(add,split);await eventually(async()=>await current()==='3/3');await ready()
 await tap('Foto entfernen')
 assert.deepEqual(await colours(),trimmed)
 await page.reload();await base.waitFor();await ready()
 assert.deepEqual(await colours(),trimmed)
 await tap('Text')
 assert.deepEqual(await colours(dialog.locator('canvas')),trimmed)
 await tap('Schliessen')
 await tap('Vorschau')
 await dialog.locator('canvas').waitFor({timeout:35000})
 await tap('Helle Ansicht')
 await eventually(async()=>String(await colours(dialog.locator('canvas')))===String(trimmed))
 await tap('Weiterzeichnen')
 await tap('Weitere Optionen');await tap('Auf diesem Gerät sichern')
 const png=dialog.getByRole('img',{name:'Deine Karte als Bild'})
 assert.ok(await png.evaluate(async img=>{
  await img.decode()
  const c=document.createElement('canvas')
  c.width=img.naturalWidth;c.height=img.naturalHeight
  const ctx=c.getContext('2d')
  ctx.drawImage(img,0,0)
  return c.toDataURL()===document.querySelector('.paper canvas').toDataURL()
 }))
 await tap('Schliessen');await tap('Bild anpassen');await tap('Foto entfernen')
 assert.deepEqual(await colours(),one)
 await tap('Foto entfernen')
 assert.ok(await button(page,'Senden').isDisabled())
 console.log(engine,'· Mehrere Fotos, Abbruch, defekte Datei, Auswahl, Zuschnitt, Drehung, Ersetzen, Entwurf, Vorschau und PNG OK')

 // The original raster must survive outside the new photo at all three panel sizes.
 await tap('Post');await page.locator('.tile').first().tap();await tap('Weiterzeichnen')
 await button(page,'Bild anpassen').waitFor();await ready()
 await tap('Bild anpassen');await pick(add,red);await button(page,next).waitFor();await ready()
 const original=page.waitForResponse(r=>r.url().endsWith('?format=pack'))
 await tap('Vorschau')
 const before=await (await original).body()
 await dialog.locator('canvas').waitFor({timeout:35000})
 await page.route('**/api/publish',r=>r.fulfill({json:{ok:true}}))
 const sent=page.waitForRequest('**/api/publish')
 await button(dialog,'Senden').tap()
 const after=Buffer.from((await sent).postDataJSON().data,'base64')
 assert.ok(valid(after))
 for(const width of widths){
  const a=block(before,width),b=block(after,width)
  assert.notDeepEqual(a,b)
  for(let y=0;y<width*3/5;y++){
   const offset=y*width/2
   assert.ok(a.subarray(offset,offset+width/4).equals(b.subarray(offset,offset+width/4)))
  }
 }
 assert.deepEqual(page.errors,[])
 console.log(engine,'· Neues Foto auf bestehender Postkarte in allen drei Displaygrössen OK')
}catch(error){
 await snap(page,engine+'-photos-failed')
 console.error(page.errors,await page.locator('.error').allTextContents())
 throw error
}finally{await browser.close()}
