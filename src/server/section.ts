import type {Widget} from '../lib/model.ts'
import {bounds,line,width,type Face,type Ink} from './typeset.ts'

// 20 native pixels inside a 24 px badge. Two-pixel strokes centred on integer coordinates.
const marks:Record<Widget,string>={
 weather:'M1 7h.3 M2 2l.6 .6 M7 1v.3 M12 3l1-1 M4 9V7A3 3 0 0 1 7 4Q10 4 10 7 M6 18C2 18 2 12 7 12C8 6 16 6 16 12C20 12 20 18 16 18Z',
 agenda:'M4 4H16Q18 4 18 6V16Q18 18 16 18H4Q2 18 2 16V6Q2 4 4 4Z M2 9H18 M6 2V6 M14 2V6 M6 13H8 M12 13H14',
 departures:'M3 14V5Q3 2 6 2H14Q17 2 17 5V14Q17 16 15 16H5Q3 16 3 14Z M5 16v2 M15 16v2 M4 10h12 M4 5h12 M7 13h.1 M13 13h.1',
 news:'M2 15V3h13v12q0 2 2 2H4Q2 17 2 15Z M18 6v10 M6 7h5 M6 10h5 M6 13h2',
 animal:'M4 15Q10 4 16 15Q17 19 12 17Q10 16 8 17Q3 19 4 15Z M2 7v2 M7 3v3 M13 3v3 M18 7v2',
 countdown:'M10 17L3 10C-2 3 6 0 10 6C14 0 22 3 17 10Z',
 apod:'M2 10a8 8 0 1 1 16 0a8 8 0 1 1-16 0M3 14l14-8 M6 10l3-2',
 air:'M2 4l5-2 6 2 5-2v14l-5 2-6-2-5 2Z M7 2v14 M13 4v14',
 peak:'M1 16L9 3l8 13Z M6 9l3 2 3-2',
 trip:'M10 18Q3 11 3 8a7 7 0 0 1 14 0Q17 11 10 18Z M12 8a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
 fuel:'M1 18h12 M3 18V3h8v15 M3 9h8 M11 12h2q1 0 1 2v1a2 2 0 0 0 4 0V7l-3-3 M16 6v3h2',
 votes:'M7 0h6v7h7v6h-7v7H7v-7H0V7h7Z',
 snow:'M10 1v18 M7 3l3 3 3-3 M7 17l3-3 3 3 M2 6l16 8 M2 14l16-8',
 ski:'M1 5L19 1M10 3V8 M5 8h10q3 0 3 4v4q0 2-2 2H4q-2 0-2-2v-4q0-4 3-4Z M3 14h14 M10 9v5',
 avalanche:'M1 17L8 3L12 11L15 7L19 17Z M5 10L8 12L10 10',
 water:'M2 16q3 3 6 0t6 0t5 0 M10 2Q2 13 10 13Q18 13 10 2Z',
 climate:'M1 9L10 2L19 9 M4 8V18H16V8 M10 8v6 M8 13h4',
 garmin:'M1 10H5L8 2L12 18L15 10H19',
 coros:'M8 2H12M10 2V5M15 7L17 5M10 8V12L13 14M10 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14Z',
}
const accents:Partial<Record<Widget,Ink>>={
 agenda:'red',news:'red',countdown:'red',votes:'red',avalanche:'red',
 weather:'blue',departures:'blue',apod:'blue',water:'blue',snow:'blue',garmin:'blue',coros:'red'
}
export function badge(k:Widget){
 const style=k==='votes'?'fill="white"':'fill="none" stroke="white" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"'
 return '<rect width="24" height="24" rx="5" fill="'+(accents[k]||'lime')+'"/>'+
  '<path transform="translate(2 2)" d="'+marks[k]+'" '+style+'/>'
}
// Keep two clear rows between the 24 px icon and the highest accent.
export function belowBadge(text:string,face:Face='lead',top=30){
 return Math.max(top,26+bounds(text,face).above)
}
export function header(k:Widget,w:number,title:string,stamp=''){
 const tagFace=width(title,'label')+width(stamp,'label')<=w-37?'label':'caption'
 const tag=width(stamp,tagFace)
 const room=w-30-(tag?tag+7:0)
 const face=width(title,'lead')<=room?'lead':width(title,'strong')<=room?'strong':'label'
 const end=w<200?w:Math.min(w,30+width(title,face)+14+tag)
 return badge(k)+line(30,Math.max(6,bounds(title,face).above),room,title,face)+line(end,7,tag,stamp,tagFace,'black','end')
}
export function at(x:number,y:number,svg:string){
 return '<g transform="translate('+Math.round(x)+' '+Math.round(y)+')">'+svg+'</g>'
}
// The secondary column belongs to the value, even when only one line is available.
export function beside(x:number,h:number,block:{height:number;svg:string;above?:number}){
 return rule(x-14,3,1,h-6)+at(x,Math.max(5,block.above??0,(h-block.height+4)/2),block.svg)
}
export function rule(x:number,y:number,w:number,h=1){
 return '<path stroke="black" stroke-dasharray="1 2" d="M'+(x+.5)+' '+(y+.5)+(w===1?'v'+h:'h'+w)+'"/>'
}
export function date(day:string){
 return day.slice(8,10)+'.'+day.slice(5,7)+'.'
}
