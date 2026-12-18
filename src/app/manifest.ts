import type {MetadataRoute} from 'next'
export default function manifest():MetadataRoute.Manifest{
 return {id:'/',name:'eink2love',short_name:'eink2love',start_url:'/',scope:'/',display:'standalone',lang:'de-CH',
  theme_color:'#faf8f3',background_color:'#faf8f3',
  icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/icon-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'},{src:'/icon-512.png',sizes:'512x512',type:'image/png'}]}
}
