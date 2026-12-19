import {sender,recipient,nameOf} from '../src/lib/model.ts'
import {readFileSync,writeFileSync} from 'node:fs'
import path from 'node:path'
process.umask(0o077)
const dir=process.env.LOVE_DIR||'.private'
const site=process.env.LOVE_ORIGIN||''
const online=/^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(site)
const access=JSON.parse(readFileSync(path.join(dir,'access.json'),'utf8'))
const pic=readFileSync('public/otter.webp').toString('base64')
for(const person of [recipient,sender]){
 const name=nameOf(person)
 const password=access[person].password
 if(!/^[A-Za-z0-9_-]{20}$/.test(password))throw new Error('Ungültiger Zugang')
 const html=`<!doctype html>
<html lang="de-CH"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>ink4fun · ${name}</title>
<style>
@page{size:A4;margin:15mm}*{box-sizing:border-box}body{margin:0;padding:24px;background:#f4f2e9;color:#173c34;font:16px/1.5 system-ui,sans-serif}article{margin:4vh auto 0;max-width:126mm;border-radius:5mm;padding:8mm 9mm 10mm;background:white;border:1px dashed #b6b9ac}
header{display:flex;align-items:center;justify-content:space-between;font-weight:700;letter-spacing:-.03em}b{color:#bb352b}img{display:block;margin:1mm auto 2mm;width:87%}a{color:#21564b;text-underline-offset:3px}
h1{font:normal 28px Georgia,serif;margin:10px 0 6px}p{margin:0 0 1em}small{color:#56635e}code{display:block;user-select:all;color:#182b24;font-size:clamp(14px,4vw,19px);letter-spacing:.07em;white-space:nowrap;font-variant-ligatures:none;font-family:Menlo,Consolas,monospace;margin-top:2px}
@media(max-width:460px){body{padding:12px}article{padding:19px}}@media print{body{background:white;padding:0}article{margin:0;break-inside:avoid}code{font-size:15pt}}
</style><article>
<header><span>ink<b>4</b>fun</span>${person===recipient?'<span>Töörlii Nummer 24 <b>❤️</b></span>':''}</header>
<img src="data:image/webp;base64,${pic}" alt="Zwei Otter">
${person===recipient?'<h1>'+name+'</h1>':'<h1>Hoi '+name+'.</h1><p>Öffne ink4fun. Melde dich mit <strong>'+name+'</strong> und diesem Passwort an.</p>'}
${online?'<p><a href="'+site+'/" rel="noreferrer">'+site.slice(8)+'</a></p>':''}
<small>Dein Passwort</small><code>${password}</code></article></html>`
 writeFileSync(path.join(dir,'Zugang-'+name+'.html'),html,{mode:0o600})
}
console.log('Zwei persönliche Zugangskarten in '+dir+' erstellt. Bitte getrennt aufbewahren.')
