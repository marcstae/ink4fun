import type {MetadataRoute} from 'next'
export default function manifest():MetadataRoute.Manifest{
 return {id:'/',name:'ink4fun',short_name:'ink4fun',start_url:'/',scope:'/',display:'standalone',lang:'de-CH',
  theme_color:'#faf8f3',background_color:'#faf8f3',
  icons:[
   {src:'/icon-192.png?v=3',sizes:'192x192',type:'image/png'},
   {src:'/icon-512.png?v=3',sizes:'512x512',type:'image/png'},
   {src:'/icon-maskable.png?v=3',sizes:'512x512',type:'image/png',purpose:'maskable'}
  ]}
}
