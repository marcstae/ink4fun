import {useEffect,useState} from 'react'
import {Download,Share} from 'lucide-react'
import {exportPng} from '../lib/export.ts'
import {message} from '../lib/client.ts'
import type {Sheet} from '../lib/drawing.ts'
import {Dialog} from './common.tsx'

export default function SaveCard({sheet,image,close}:{sheet:Sheet;image?:HTMLImageElement;close:()=>void}){
 const [png,setPng]=useState<{file:File;url:string;share:boolean}>()
 const [busy,setBusy]=useState(false)
 const [error,fail]=useState('')
 useEffect(()=>{
  let active=true,url=''
  // Create the file before the next tap. WebKit needs that tap to open its share sheet.
  void exportPng(sheet,image).then(file=>{
   if(!active)return
   url=URL.createObjectURL(file)
   let share=false
   try{share=typeof navigator.share==='function'&&!!navigator.canShare?.({files:[file]})}
   catch{ /* The download link works even when file sharing is blocked. */ }
   setPng({file,url,share})
  }).catch(e=>{if(active)fail(message(e))})
  return ()=>{active=false;if(url)URL.revokeObjectURL(url)}
 },[sheet,image])
 async function share(){
  if(!png||busy)return
  setBusy(true);fail('')
  try{
   await navigator.share({files:[png.file]})
   close()
  }catch(e){
   if((e as {name?:string})?.name!=='AbortError')fail('Teilen ist gerade nicht möglich. Halte das Bild gedrückt oder lade es als PNG herunter.')
  }finally{setBusy(false)}
 }
 return <Dialog title="Bild sichern" close={close}>
  <div className="stack save-card">
   {png?<><img className="card-image" src={png.url} alt="Deine Karte als Bild"/>
    {png.share&&<>
     <p>Auf dem iPhone und iPad im Teilen-Menü «Bild sichern» oder «In Dateien sichern» wählen.</p>
     <button className="primary" onClick={()=>void share()} disabled={busy}><Share/>Teilen …</button>
    </>}
    {!png.share&&<p>Auf dem Handy kannst du auch das Bild gedrückt halten, um es zu sichern.</p>}
    <a href={png.url} download={png.file.name} className={png.share?'subtle':'primary'}><Download/>PNG herunterladen</a>
   </>:!error&&<p role="status">Bild wird vorbereitet …</p>}
   {error&&<p role="alert" className="error">{error}</p>}
  </div>
 </Dialog>
}
