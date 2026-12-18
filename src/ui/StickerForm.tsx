import {useEffect,useRef,useState,type ReactNode} from 'react'
import {ChevronDown,ImagePlus} from 'lucide-react'
import {base64,call,message,request,uid} from '../lib/client.ts'
import {photoBlob,photoTypes} from '../lib/photo.ts'
import {categories,categoryKey,photoCategory,type Account,type Entry} from '../lib/model.ts'
import {Dialog} from './common.tsx'

export type StickerDetails={title:string;category:string}
type FormProps={entries:Entry[];initialCategory:string;defaultName?:string;disabled:boolean;save:(details:StickerDetails)=>void;children?:ReactNode}
export function StickerForm({entries,initialCategory,defaultName,disabled,save,children}:FormProps){
 const [name,setName]=useState(defaultName?.slice(0,70)||'')
 const [category,setCategory]=useState(initialCategory)
 const [custom,setCustom]=useState('')
 const choices=categories(entries)
 const chosen=category||choices.find(c=>categoryKey(c)===categoryKey(custom))||custom.trim()
 const title=name.trim()||(defaultName===undefined?'Foto':'')
 const valid=!!title&&!!chosen&&categoryKey(chosen)!=='alle'
 return <form className="stack" onSubmit={e=>{e.preventDefault();if(valid&&!disabled)save({title,category:chosen})}}>
  <label>Name des Stickers<input autoFocus={defaultName!==undefined} value={name} maxLength={70} placeholder={defaultName===undefined?'Optional':undefined} onChange={e=>setName(e.target.value)}/></label>
  <label className="category-field">Kategorie<select value={category} onChange={e=>setCategory(e.target.value)}>
   {choices.map(c=><option key={c} value={c}>{c}</option>)}
   <option value="">Neue Kategorie …</option>
  </select><ChevronDown aria-hidden="true"/></label>
  {!category&&<label>Neue Kategorie<input autoFocus value={custom} maxLength={36} placeholder="Zum Beispiel Insider" onChange={e=>setCustom(e.target.value)}/></label>}
  {categoryKey(chosen)==='alle'&&<small role="alert">Bitte einen anderen Kategorienamen wählen.</small>}
  {children}
  <button type="submit" className="primary" disabled={!valid||disabled}>Für beide speichern</button>
 </form>
}

const encode=async(blob:Blob)=>base64(new Uint8Array(await blob.arrayBuffer()))
function UploadDialog({file,account,saved,close}:{file:File;account:Account;saved:()=>void;close:()=>void}){
 const [id]=useState(uid)
 const [original,setOriginal]=useState<Blob>()
 const [cutout,setCutout]=useState<Blob>()
 const [remove,setRemove]=useState(false)
 const [url,setUrl]=useState('')
 const [size,setSize]=useState('')
 const [error,fail]=useState('')
 const [busy,setBusy]=useState('')
 const image=remove&&cutout?cutout:original
 useEffect(()=>{
  void photoBlob(file,true).then(setOriginal,e=>fail(message(e)))
 },[file])
 useEffect(()=>{
  if(!image)return
  const src=URL.createObjectURL(image)
  setSize('');setUrl(src)
  return ()=>URL.revokeObjectURL(src)
 },[image])
 async function toggle(value:boolean){
  if(!original||busy)return
  fail('');setRemove(value)
  if(value&&!cutout){
   setBusy('Hintergrund wird entfernt …')
   try{setCutout(await (await request('cutout',{sticker:await encode(original)})).blob())}
   catch(e){setRemove(false);fail(message(e))}
   finally{setBusy('')}
  }
 }
 async function save(details:StickerDetails){
  if(!image||busy)return
  setBusy('Sticker wird gespeichert …');fail('')
  try{
   await call('publish',{request:id,kind:'motif',phase:account.phase,due:0,...details,sticker:await encode(image)})
   saved()
  }catch(e){fail(message(e));setBusy('')}
 }
 return <Dialog title="Sticker hochladen" close={()=>{if(!busy||remove&&!cutout)close()}}>
  <div className="stack small">
   <div className="sticker-preview">
    {url?<img src={url} alt="Vorschau des Stickers" onLoad={e=>setSize(e.currentTarget.naturalWidth+' × '+e.currentTarget.naturalHeight+' px')}/>:!error&&<span role="status">Bild wird geladen …</span>}
    {busy&&<span role="status">{busy}</span>}
   </div>
   <div className="row between wrap">
    <label className="check"><input type="checkbox" checked={remove} disabled={!original||!!busy} onChange={e=>void toggle(e.target.checked)}/>Hintergrund entfernen</label>
    <small>{size}</small>
   </div>
   <StickerForm entries={account.entries} initialCategory={photoCategory} disabled={!size||!!busy} save={save}>
    {error&&<p className="error" role="alert">{error}</p>}
   </StickerForm>
  </div>
 </Dialog>
}

export function UploadSticker({account,saved}:{account:Account;saved:()=>void}){
 const input=useRef<HTMLInputElement>(null)
 const [file,select]=useState<File>()
 return <>
  <input hidden ref={input} type="file" accept={photoTypes} onChange={e=>{select(e.target.files?.[0]);e.target.value=''}}/>
  <button className="primary" onClick={()=>input.current?.click()}><ImagePlus/>Sticker hochladen</button>
  {file&&<UploadDialog file={file} account={account} close={()=>select(undefined)} saved={()=>{select(undefined);saved()}}/>}
 </>
}
