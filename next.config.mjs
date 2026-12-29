import profile from './pb/pb_hooks/profile.json' with {type:'json'}
import {contentPolicy} from './src/server/csp.mjs'

export default {
 output: 'standalone', poweredByHeader: false, devIndicators: false,
 // The app never uses next/image. Without this, /_next/image resizes pictures for anyone.
 images:{unoptimized:true},
 outputFileTracingExcludes:{'/api/*':['./output/'+(profile.library==='starter'?'bibliothek':'starter')+'/**','./node_modules/onnxruntime-node/bin/napi-v6/!('+process.platform+')/**/*',
   './node_modules/onnxruntime-node/bin/napi-v6/'+process.platform+'/!('+process.arch+')/**/*']},
 outputFileTracingIncludes:{'/api/*':['./src/server/agenda.mjs','./node_modules/ical.js/package.json','./node_modules/ical.js/dist/ical.js',
   './models/*','./output/tiere/*.png','./output/'+profile.library+'/*','./node_modules/onnxruntime-node/bin/napi-v6/'+process.platform+'/'+process.arch+'/*']},
 webpack(config,{isServer,webpack}){
   // Only the optional file:// blue-noise loader in EPD Optimize uses Node's filesystem.
   if(!isServer)config.plugins.push(new webpack.IgnorePlugin({resourceRegExp:/^node:fs\/promises$/,contextRegExp:/epdoptimize/}))
   if(!isServer)config.plugins.push(new webpack.IgnorePlugin({resourceRegExp:/^module$/,contextRegExp:/libraw-wasm/}))
   return config
 },
 serverExternalPackages: ['sharp','onnxruntime-node'],
 async headers() {
   return [{source:'/:path*',headers:[
    {key:'Content-Security-Policy',value:contentPolicy()},
    {key:'X-Frame-Options',value:'DENY'},
    {key:'X-Content-Type-Options',value:'nosniff'},
    {key:'Referrer-Policy',value:'no-referrer'},
    {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=()'}
   ]}, {source:'/api/device',headers:[{key:'Cache-Control',value:'private, no-store, no-transform'}]},
   {source:'/_next/static/chunks/photo-decoder.:hash.js',headers:[{key:'Content-Security-Policy',value:"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'"}]},
   {source:'/sw.js',headers:[{key:'Cache-Control',value:'no-cache'}]}]
 }
}
