type Point=[number,number] // Unix minutes and percent. -1 marks external power.
function median(a:Point[]){
 const values=a.map(p=>p[1]).sort((x,y)=>x-y)
 return values[Math.floor(values.length/2)]
}
// Estimate time until the panel's 10% standby. Compare multi-hour windows, never adjacent ADC readings.
export function runtimeHours(log:Point[],percent:number,now:number):number|null{
 if(percent<0)return null
 if(percent<=10)return 0
 const minute=Math.floor(now/60000)
 let run:Point[]=[],weight=0,drain=0
 function finish(){
  if(run.length<6)return
  const span=run.at(-1)![0]-run[0][0]
  if(span<1440)return
  const fall=median(run.slice(0,3))-median(run.slice(-3))
  if(fall<3)return
  const duration=run.at(-2)![0]-run[1][0]
  const recency=2**((run.at(-1)![0]-minute)/(7*1440))
  weight+=duration*recency
  drain+=fall*recency
 }
 for(const point of log){
  const [t,b]=point
  if(t<minute-28*1440||t>minute)continue
  const last=run.at(-1)
  if(b<0||last&&(t-last[0]>8*60||b>last[1]+5)){
   finish();run=[]
  }
  if(b>=0){
   run.push(point)
   if(t-run[0][0]>=7*1440){finish();run=[point]}
  }
 }
 finish()
 return drain?Math.max(1,Math.round((percent-10)*weight/(60*drain))):null
}
