import type {Widget} from '../lib/model.ts'
import {line,width,type Ink} from './typeset.ts'

const marks:Record<Widget,string>={
 weather:'M4 16a4 4 0 0 1 2-7 5 5 0 0 1 10 2 3 3 0 0 1 0 6H5Z M2 5l1 1 M7 2v1 M12 2l-1 1',
 agenda:'M3 4h14v13H3Z M3 8h14 M6 2v4 M14 2v4 M7 12h2',
 departures:'M4 15V5Q4 2 7 2H13Q16 2 16 5V15H4Z M6 16v2 M14 16v2 M5 10h10 M5 5h10 M7 12.5h.2 M13 12.5h.2',
 news:'M2 16V3h13v12q0 2 2 2H4Q2 17 2 16Z M18 6v10 M5 7h7 M5 10h2 M5 13h2 M10 10h2v3h-2Z',
 animal:'M4 14q6-11 12 0t-6 2q-8 3-6-2Z M2 8v1 M7 4v1 M13 4v1 M18 8v1',
 countdown:'M10 17L3 10C-2 3 6 0 10 6C14 0 22 3 17 10Z',
 apod:'M2 10a8 8 0 1 1 16 0a8 8 0 1 1-16 0M3 14l14-8 M6 10l3-2',
 air:'M2 4l5-2 6 2 5-2v14l-5 2-6-2-5 2Z M7 2v14 M13 4v14',
 peak:'M1 16L9 3l8 13Z M6 9l3 2 3-2',
 trip:'M10 18Q3 11 3 8a7 7 0 0 1 14 0Q17 11 10 18Z M12 8a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
 fuel:'M1 18h12 M3 18V3h8v15 M3 9h8 M11 12h2q1 0 1 2v1a2 2 0 0 0 4 0V7l-3-3 M16 6v3h2',
 votes:'M7 0h6v7h7v6h-7v7H7v-7H0V7h7Z',
 snow:'M10 1v18 M6 3l4 4 4-4 M6 17l4-4 4 4 M2 6l16 8 M2 14l16-8',
 ski:'M1 6L19 1M10 4V8 M6 8h8q3 0 3 3v4q0 3-3 3H6q-3 0-3-3v-4q0-3 3-3Z M3 13h14 M10 9v4',
 avalanche:'M1 17L8 3L12 11L15 7L19 17Z M5 10L8 12L10 10',
 water:'M2 16q3 3 6 0t6 0t5 0 M10 2Q2 13 10 13Q18 13 10 2Z',
}
const accents:Partial<Record<Widget,Ink>>={
 agenda:'red',news:'red',countdown:'red',votes:'red',avalanche:'red',
 weather:'blue',departures:'blue',apod:'blue',water:'blue',snow:'blue'
}
export function badge(k:Widget){
 const style=k==='votes'?'fill="white"':'fill="none" stroke="white" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"'
 return '<rect width="22" height="22" rx="5" fill="'+(accents[k]||'lime')+'"/>'+
  '<path transform="translate(3 3) scale(.8)" d="'+marks[k]+'" '+style+'/>'
}
export function header(k:Widget,w:number,title:string,stamp=''){
 const tagFace=width(title,'label')+width(stamp,'body')<=w-37?'body':'caption'
 const tag=width(stamp,tagFace)
 const room=w-30-(tag?tag+7:0)
 const face=width(title,'lead')<=room?'lead':width(title,'strong')<=room?'strong':'label'
 return badge(k)+line(30,6,room,title,face)+line(w,6,tag,stamp,tagFace,'black','end')
}
export function rule(x:number,y:number,w:number,h=1){
 return '<path stroke="black" stroke-dasharray="1 2" d="M'+(x+.5)+' '+(y+.5)+(w===1?'v'+h:'h'+w)+'"/>'
}
export function date(day:string){
 return day.slice(8,10)+'.'+day.slice(5,7)+'.'
}
