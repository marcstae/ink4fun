import {assetPath} from '../src/server/render.ts'
import sharp from 'sharp'
for (const size of [180,192,512])await sharp('public/icon.svg').resize(size,size).png().toFile('public/icon-'+size+'.png')
await sharp(assetPath('m24')).resize(1200,720).webp({quality:90}).toFile('public/otter.webp')
