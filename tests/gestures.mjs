import {recipient} from '../src/lib/model.ts'
import assert from 'node:assert/strict'
import {button,launch,signIn,snap,eventually} from './web-client.mjs'

// Drive browser pointer capture, including pressure and touch cancellation.
const browser=await launch()
const p=await signIn(browser,recipient,1024,768)
const cdp=await p.context().newCDPSession(p)
const click=name=>button(p,name).click()
const paper=p.locator('.paper')
const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
const pen=(type,x,y,force)=>cdp.send('Input.dispatchMouseEvent',{type,pointerType:'pen',x,y,force,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:type==='mouseMoved'?0:1})
try{
 await eventually(async()=>await paper.evaluate(el=>el.clientWidth>540))
 await click('Mehr Platz')
 const box=await paper.boundingBox()
 const x=box.x+box.width/2,y=box.y+box.height/2
 const finger=(dx,dy,id)=>({x:x+dx,y:y+dy,id,radiusX:15,radiusY:15})
 await touch('touchStart',finger(0,0,1))
 await touch('touchMove',finger(40,10,1))
 await touch('touchCancel')
 assert.ok(await button(p,'Rückgängig').isDisabled())
 const pinch=async()=>{
  await touch('touchStart',finger(-50,0,1),finger(50,0,2))
  await touch('touchMove',finger(-120,0,1),finger(120,0,2))
  await touch('touchEnd')
  await eventually(async()=>(await paper.boundingBox()).width>2*box.width)
  assert.ok(await button(p,'Rückgängig').isDisabled())
  await click('Ganzes Bild')
 }
 await pinch()
 await click('Weitere Optionen')
 await click('Zeichnen einrichten')
 await p.getByLabel('Nur mit Stift oder Maus zeichnen').check()
 await click('Fertig')
 await p.touchscreen.tap(x,y)
 assert.ok(await button(p,'Rückgängig').isDisabled())
 await pinch()
 await click('Pinsel')
 await pen('mousePressed',x-180,y,.16)
 for(let i=-170;i<=180;i+=10){
  if(i===-60)await touch('touchStart',finger(90,90,1))
  if(i===60)await touch('touchEnd')
  await pen('mouseMoved',x+i,y,i<0?.16:.95)
 }
 await pen('mouseReleased',x+180,y,0)
 await eventually(()=>button(p,'Rückgängig').isEnabled())
 const widths=await paper.locator('canvas').nth(1).evaluate(el=>{
  const ctx=el.getContext('2d')
  return [0.38,0.62].map(f=>ctx.getImageData(el.width*f,0,1,el.height).data.filter((alpha,i)=>i%4===3&&alpha>120).length)
 })
 assert.ok(widths[0]>0&&widths[0]<widths[1],JSON.stringify(widths))
 await p.keyboard.press('Control+z')
 await eventually(()=>button(p,'Rückgängig').isDisabled())
 await p.keyboard.press('Control+Shift+z')
 await eventually(()=>button(p,'Rückgängig').isEnabled())
 await click('Radierer')
 await pen('mousePressed',x-200,y,.5)
 await pen('mouseMoved',x+200,y,.5)
 await pen('mouseReleased',x+200,y,0)
 await eventually(()=>button(p,'Senden').isDisabled())
 await click('Rückgängig')
 await eventually(()=>button(p,'Senden').isEnabled())
 await click('Pinsel')
 await snap(p,'tablet-stroke')
 for(const [width,height] of [[375,667],[844,390],[320,568],[667,375],[568,320],[820,1180]]){
  await p.setViewportSize({width,height})
  await eventually(async()=>(await paper.boundingBox()).width<=width)
  await snap(p,'focus-'+width)
  const compact=button(p,'Farbe und Stärke')
  if(await compact.isVisible())await compact.click()
  await button(p,'Blau').click()
  if(await p.locator('dialog[open]').count())await click('Fertig')
  await button(p,'Radierer').click({trial:true})
  await button(p,'Text').click({trial:true})
  await button(p,'Werkzeuge zeigen').click({trial:true})
  await button(p,'Senden').click({trial:true})
 }
 assert.deepEqual(p.errors,[])
 console.log('Zwei Finger, Abbruch, Handballen, Stiftdruck, Tastatur, Werkzeuge und Fokus in sechs Formaten OK')
}catch(e){
 await p.screenshot({path:'.build/gestures-failed.png'})
 console.error(p.errors)
 throw e
}finally{await browser.close()}
