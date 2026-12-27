// Independent workers advance ordinary, seeded games through the public controller API.
// No timestep changes, edited aircraft, free ground traffic, or automatic score corrections.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {availableParallelism} from 'node:os'
import {writeFileSync} from 'node:fs'
const get=(name,d)=>process.argv.find(v=>v.startsWith('--'+name+'='))?.split('=')[1]??d
const integer=(name,d,max)=>{const v=Number(get(name,d));if(!Number.isInteger(v)||v<1||v>max)throw Error('Invalid '+name);return v}
const n=integer('count',100,10000),jobs=integer('jobs',Math.min(6,availableParallelism()),16)
const interactiveState=process.argv.includes('--interactive-state')
const peak=process.argv.includes('--peak'),duration=peak?30:60
const airports=['ALDER'],shifts=[],reports=[],tasks=[]
const batch=Math.ceil(n/Math.ceil(jobs*2))
for(let offset=0;offset<n;offset+=batch)for(const airport of airports)
 tasks.push({airport,offset,count:Math.min(n-offset,batch)})
async function worker(){
 while(tasks.length){
  const {airport,offset,count}=tasks.shift()
  const child=spawn(process.execPath,['--import','tsx','scripts/quality/stress.ts','--details','--airport='+airport,'--offset='+offset,'--count='+count,'--duration='+duration,...(peak?['--peak']:[]),...(interactiveState?['--interactive-state']:[])],{stdio:['ignore','pipe','inherit']})
  const done=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve)})
  let last
  for await(const line of createInterface({input:child.stdout})){
   const row=JSON.parse(line)
   if(row.shift){shifts.push(row.shift);console.error(shifts.length+'/'+n*2,airport,row.shift.seed,row.shift.seconds+'s',row.shift.movements+' movements')}
   else if(row.airport){reports.push(row);last=row}
  }
  const code=await done
  if(!last||last.shifts!==count||last.airport!==airport||last.offset!==offset)throw Error('Incomplete shard: '+airport+' '+offset)
  if(code!==0)process.exitCode=1
 }
}
await Promise.all(Array.from({length:jobs},worker))
const summary=[]
for(const airport of airports){
 const rows=shifts.filter(s=>s.airport===airport).sort((a,b)=>b.movements-a.movements||a.seed.localeCompare(b.seed))
 if(rows.length!==n||new Set(rows.map(s=>s.seed)).size!==n)throw Error('Missing or repeated seeds')
 const shards=reports.filter(s=>s.airport===airport)
 const totals={}
 for(const k of ['aircraftStateChecks','nonFiniteStates','stoppedMovementViolations','offGraphMotion','brakeViolations','earlyEnds','movementStallSignals','authorizedStopSignals','identityViolations','retiredCallsignReuses','standOverlapSamples','postStartSurfaceEntries','airborneEntries','recycledInboundAirframes'])
  totals[k]=shards.reduce((v,s)=>v+s[k],0)
 const serious={}
 for(const r of shards)for(const [k,v]of Object.entries(r.seriousTypes))serious[k]=(serious[k]??0)+v
 const completed=rows.filter(s=>s.seconds>=duration*60)
 const peakRateByWeather={}
 for(const s of completed)peakRateByWeather[s.preset]=Math.max(peakRateByWeather[s.preset]??0,s.movements*60/duration)
 summary.push({airport,duration,interactiveState,shifts:n,completed:completed.length,...totals,serious,
  shiftsWithLongStationaryAuthoritiesAtEnd:rows.filter(s=>s.activeAtEnd).length,peakRateByWeather,
  peakRun:completed[0],peakCleanRun:completed.find(s=>!s.incidents&&!s.stops&&!s.stall)??null})
}
console.log(JSON.stringify(summary,null,2))
if(get('output'))writeFileSync(get('output'),JSON.stringify({summary,shifts,reports},null,2))
