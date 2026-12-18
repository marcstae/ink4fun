import {assetPath} from '../src/server/render.ts'
import sharp from 'sharp'
for (const size of [180,192,512])await sharp('public/icon.svg').resize(size,size).png().toFile('public/icon-'+size+'.png')
await sharp('public/favicon.svg',{density:576}).resize(32,32).png().toFile('public/icon-32.png')
// Keep both cards inside the circular safe area on launchers that crop icons.
await sharp('public/icon.svg').resize(400,400).extend({top:56,bottom:56,left:56,right:56,extendWith:'copy'}).png().toFile('public/icon-maskable.png')
await sharp(assetPath('m24')).resize(1200,720).webp({quality:90}).toFile('public/otter.webp')
