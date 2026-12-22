// Rolling foreground frame samples. CPU work is not the refresh interval.
const N=600, intervals=new Float64Array(N), work=new Float64Array(N)
let start=0,cursor=0,count=0,physics=0,aircraft=0
export function recordPhysics(ms:number){physics+=ms}
export function recordRender(ms:number,n:number){
 const now=performance.now()
 if(start&&now-start<500&&physics>0){
  intervals[cursor]=now-start;work[cursor]=ms+physics;aircraft=n
  cursor=(cursor+1)%N;count=Math.min(N,count+1)
 }
 start=now;physics=0
}
export function resetBudget(){start=cursor=count=physics=aircraft=0}
export function reportBudget(){
 const span=intervals.slice(0,count).sort(),cpu=work.slice(0,count).sort()
 const p95=(x:Float64Array)=>Number(x[Math.max(0,Math.ceil(x.length*.95)-1)]?.toFixed(2))||0
 const heap=(performance as Performance&{memory?:{usedJSHeapSize:number}}).memory
 return {samples:count,aircraft,intervalP95:p95(span),cpuP95:p95(cpu),fps:Math.round(1000*count/(span.reduce((sum,x)=>sum+x,0)||1)),heapMB:heap?Math.round(heap.usedJSHeapSize/1048576):null}
}
