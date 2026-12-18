import type {Metadata,Viewport} from 'next'
import {connection} from 'next/server'
import '@fontsource-variable/nunito-sans'
import '@fontsource/lora/latin-500.css'
import '@fontsource/lora/latin-400-italic.css'
import './app.css'
import './studio.css'

export const metadata:Metadata={
 title:'eink2love',description:'Zeichnen und einander Post aufs Display schicken.',
 applicationName:'eink2love',appleWebApp:{capable:true,statusBarStyle:'default',title:'eink2love'},
 icons:{
  icon:[{url:'/icon-32.png?v=3',sizes:'32x32',type:'image/png'},{url:'/favicon.svg?v=3',sizes:'any',type:'image/svg+xml'}],
  apple:{url:'/icon-180.png?v=3',sizes:'180x180',type:'image/png'}
 },
 robots:{index:false,follow:false}
}
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#faf8f3'}
export default async function RootLayout({children}:{children:React.ReactNode}){
 // Always fetch the entry point for the current release. Static assets remain cacheable.
 await connection()
 return <html lang="de-CH"><body>{children}</body></html>
}
