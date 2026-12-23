// Keep private pictures, API responses and the authenticated editor out of the app cache.
const version='ink4fun-v4'
const publicFiles=['/offline.html','/icon-192.png?v=3','/icon-512.png?v=3','/icon-maskable.png?v=3','/otter.webp']
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(c=>c.addAll(publicFiles))))
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
 keys.filter(k=>(k.startsWith('ink4fun-')||k.startsWith('eink2love-'))&&k!==version).map(k=>caches.delete(k))
))))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(event.request.method!=='GET'||url.origin!==self.location.origin)return
 if(event.request.mode==='navigate'&&url.pathname==='/')event.respondWith(
  // During a restart the proxy answers with its own error page. fetch only rejects without a connection.
  fetch(event.request).then(async r=>r.status<500?r:await caches.match('/offline.html')||r,()=>caches.match('/offline.html')))
 else if(publicFiles.includes(url.pathname+url.search))event.respondWith(caches.match(event.request).then(r=>r||fetch(event.request)))
})
