import assert from 'node:assert/strict'
import {button,launch,signIn,state,snap,eventually,origin} from './web-client.mjs'
import {sender,swissTime,widgets} from '../src/lib/model.ts'

const engine=process.env.ENGINE||'chromium'
const browser=await launch(engine)
const page=await signIn(browser,sender,402,874)
const original=(await state(page)).settings
const click=name=>button(page,name).click()
const check=name=>page.getByRole('checkbox',{name,exact:true})
const save=()=>click('Speichern')
const capture=async(id,name)=>{
 await page.locator('#widget-'+id).evaluate(el=>el.scrollIntoView({block:'center'}))
 await snap(page,engine+'-'+name)
}
async function choose(path,label,prompt,search,result,choice){
 await page.route('**/api/'+path,route=>route.fulfill({json:[result]}))
 const field=page.getByRole('searchbox',{name:label})
 await field.fill(search);await click(prompt+' suchen');await click(choice)
 assert.equal(await field.inputValue(),choice)
}
try{
 // Force browsers with native JPEG XL through the same worker used on older devices.
 await click('Sticker')
 await page.evaluate(()=>{
  const decode=HTMLImageElement.prototype.decode
  HTMLImageElement.prototype.decode=function(){
   if(!this.src.startsWith('blob:'))return decode.call(this)
   HTMLImageElement.prototype.decode=decode
   return Promise.reject(Error('Kein JPEG XL'))
  }
 })
 const [picker]=await Promise.all([page.waitForEvent('filechooser'),click('Sticker hochladen')])
 const worker=page.waitForEvent('worker',{predicate:w=>w.url().includes('photo-decoder')})
 // 42 × 23 opaque cyan pixels, lossless.
 await picker.setFiles({name:'probe.jxl',mimeType:'image/jxl',buffer:Buffer.from('/wqwAFKAlQgIEABYAEsYixUA1BNj0MS5gAQAggPSBxT5iio=','base64')})
 await worker
 const dialog=page.getByRole('dialog')
 const dims=await dialog.locator('img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]})
 assert.deepEqual(dims,[42,23])
 await button(dialog,'Schliessen').click()
 await click('Display');await click('Mit Widgets')
 assert.equal(await button(page,'Mit Widgets').getAttribute('aria-pressed'),'true')
 assert.equal(await button(page,'Vollbild').getAttribute('aria-pressed'),'false')
 assert.equal(await page.locator('.widget-list .widget-switch').count(),widgets.length)
 const iconColor=key=>page.locator('.widget-icon.'+key).evaluate(el=>getComputedStyle(el).color)
 const palette=await Promise.all(['agenda','weather','departures','news','snow'].map(iconColor))
 assert.equal(new Set(palette).size,5)
 const countdownColor=await iconColor('countdown')
 await page.evaluate(()=>window.scrollTo(0,0))
 await snap(page,engine+'-widgets')
 await click('Entdecken')
 await check('Countdown').check()
 assert.equal(await iconColor('countdown'),countdownColor)
 await page.getByLabel('Ereignis',{exact:true}).fill('Ferien im Tessin')
 const target=swissTime((await state(page)).time+864e6).slice(0,10)
 await page.getByLabel('Datum',{exact:true}).fill(target)
 await click('Reise')
 await capture('countdown','countdown')
 await check('Ausflugsidee').check()
 await page.getByRole('link',{name:'In Google Maps öffnen'}).waitFor()
 await capture('trip','trip')
 await check('Otter & Ente').check()
 await page.getByLabel('Illustration').selectOption('duck')
 await click('Vorschau')
 await dialog.locator('.card-image').waitFor({timeout:18000})
 assert.match(await dialog.locator('.selection-preview').innerText(),/Otter & Ente/)
 const position=original.order.filter(k=>['countdown','trip','animal'].includes(k)).indexOf('animal')
 assert.ok(position>=0)
 const coloured=await dialog.locator('.card-image').evaluate(async(img,row)=>{
  await img.decode()
  const view=document.createElement('canvas')
  view.width=800;view.height=480
  const ctx=view.getContext('2d')
  ctx.drawImage(img,0,0)
  const {data}=row===2?ctx.getImageData(252,372,96,96):ctx.getImageData(612,240*row+44,176,176)
  let count=0
  for(let i=0;i<data.length;i+=4)if(data[i]-data[i+2]>60)count++
  return count
 },position)
 assert.ok(coloured>100,'Die Ente muss auch im Produktionsbuild gerendert werden.')
 await snap(page,engine+'-animal-preview')
 await button(dialog,'Zurück').click()
 await click('Alltag')
 await check('Villoel · Bleifrei 95').check()
 await check('Lohnt sich die Fahrt?').check()
 const value=page.getByLabel('Verbrauch (l/100 km)')
 await value.fill('')
 await save()
 await page.getByText('Bitte Strecke, Verbrauch und Tankmenge prüfen.').waitFor()
 await value.fill('6,7')
 await capture('fuel','fuel')
 await page.route('**/api/headlines?widget=votes',route=>route.fulfill({json:{}}))
 const auto=check('Automatische Auswahl')
 assert.equal(await auto.isChecked(),false)
 await check('Abstimmungen').check()
 assert.ok(await auto.isChecked())
 await page.getByLabel('Ergebnisse für').selectOption('town')
 await choose('municipalities','Gemeinde','Gemeinde','Baden',{town:'Baden',canton:'AG',townId:'4021'},'Baden · AG')
 await click('Draussen')
 await check('Skigebiet').check()
 await choose('resorts','Skigebiet','Skigebiet','Engel',{skiId:'engelberg-titlis-123',resort:'Engelberg Titlis'},'Engelberg Titlis')
 assert.equal(await page.getByText('Täglich abwechseln').count(),0)
 await check('Lawinenbulletin').check()
 assert.ok(await auto.isChecked())
 assert.match(await page.locator('#auto-help').innerText(),/4 Plätze für 7 Widgets/)
 await page.locator('.auto-jump').click()
 assert.ok(await auto.evaluate(el=>document.activeElement===el))
 await auto.uncheck()
 assert.match(await page.locator('#auto-help').innerText(),/Reihenfolge/)
 await choose('regions','Warnregion','Warnregion','Davos',{avalancheId:'1221',avalancheRegion:'Davos'},'Davos')
 await check('Wassertemperatur').check()
 await choose('waters','Fluss, See oder Ort','Messstelle','Brugg',{waterStation:'Aare · Brugg',waterId:'1234'},'Aare · Brugg')
 await check('Wetterwarnungen').check()
 assert.equal(await auto.isChecked(),false)
 await auto.check()
 await page.locator('.auto-choice summary').click()
 await snap(page,engine+'-automatic')
 await page.locator('.auto-choice summary').click()
 await page.getByRole('button',{name:/^Aktiv 9$/}).click()
 assert.equal(await page.locator('.widget-list .widget-switch').count(),9)
 await page.setViewportSize({width:320,height:652})
 await capture('fuel','narrow')
 await save()
 await eventually(async()=>(await state(page)).settings.trip)
 const s=(await state(page)).settings
 assert.equal(s.smart,true)
 assert.ok(!('when' in s)&&!('rotate' in s))
 assert.deepEqual([s.layout,s.eventDate,s.symbol,s.pet,s.consumption,s.level,s.townId],['both',target,'plane','duck',6.7,'town','4021'])
 await page.setViewportSize({width:1220,height:882})
 await page.reload();await click('Display');await click('Countdown einstellen')
 assert.equal(await button(page,'Reise').getAttribute('aria-pressed'),'true')
 assert.ok(await auto.isChecked())
 await capture('countdown','desktop-widgets')
 assert.deepEqual(page.errors,[])
 console.log(engine,'· JPEG XL im Worker, Countdown, Ausflug, Tageswechsel, Verbrauch, Ort, Berggebiet, Gewässer und Warnregion OK')
}catch(error){
 await page.screenshot({path:'.build/'+engine+'-widget-failed.png'})
 console.log(page.errors,await page.locator('.error').allTextContents())
 throw error
}finally{
 const res=await page.request.post(origin+'/api/settings',{headers:{origin},data:{settings:original}})
 await browser.close()
 assert.ok(res.ok())
}
