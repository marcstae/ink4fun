import {readFileSync} from 'node:fs'

// Written by next build and new for every release. Missing in next dev and in unit tests.
export const build=(()=>{
 try{return readFileSync('.next/BUILD_ID','utf8').trim()}catch{return ''}
})()
