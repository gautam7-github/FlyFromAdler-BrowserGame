// Exercise the actual gameplay scope, including its event listeners, without relying
// on snapshots of a particular GPU or font. This does not check pixel legibility.
import {afterAll,expect,it,vi} from 'vitest'
import {Scope} from '../../src/view/canvas/Scope'
import {surface} from '../../src/view/canvas/map'
import {createPreStagedTestSimulation as createSimulation} from '../../src/model'
import {prefDefaults} from '../../src/controller/core'

vi.hoisted(()=>vi.stubGlobal('Path2D',class{
  moveTo(){} lineTo(){} quadraticCurveTo(){} addPath(){}
}))
let root:ReturnType<typeof canvas>,cleanup:()=>void,frame:FrameRequestCallback
vi.mock('react',()=>({
  useRef:(v:unknown)=>({current:v===null?root:v}),
  useEffect:(f:()=>()=>void)=>{cleanup=f()}
}))
afterAll(()=>vi.unstubAllGlobals())
let basePaints=0,labels:string[]=[],stacks:number[]=[],detailScale=false
function canvas(){
  const depth=stacks.push(0)-1
  const handlers:Record<string,(e:Partial<WheelEvent>)=>void>={}
  const ctx=new Proxy<Record<string,unknown>>({
    globalAlpha:1,lineWidth:1,measureText:(s:string)=>({width:String(s).length*6})
  },{get(target,k:string){
    if(k in target)return target[k]
    return (...args:unknown[])=>{
      if(args.some(x=>typeof x==='number'&&!Number.isFinite(x)))throw Error('Nonfinite '+k)
      if(depth===1&&k==='fillRect'&&args[2]===1440&&args[3]===780)basePaints++
      if(k==='scale'&&typeof args[0]==='number'&&args[0]>=4&&args[0]<=8&&args[1]===args[0])detailScale=true
      if(k==='fillText')labels.push(String(args[0]))
      if(k==='save')stacks[depth]++
      if(k==='restore'&&--stacks[depth]<0)throw Error('Unbalanced canvas restore')
      if(k.includes('Gradient'))return {addColorStop(){}}
    }
  }})
  return {getContext:()=>ctx,dataset:{},getBoundingClientRect:()=>({left:0,top:0}),
    addEventListener:(k:string,f:typeof handlers[string])=>{handlers[k]=f},removeEventListener(){},
    style:{},setPointerCapture(){},handlers,clientWidth:1440,clientHeight:780}
}
for(const airport of ['ADLER'] as const)for(const theme of ['Obsidian','Dusk','Night']){
  it(airport+' '+theme+' draws field, contact, remote, hold and radar views without changing traffic',()=>{
    vi.stubGlobal('window',{devicePixelRatio:1})
    vi.stubGlobal('document',{createElement:canvas})
    vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}})
    vi.stubGlobal('requestAnimationFrame',(f:FrameRequestCallback)=>{frame=f;return 1})
    vi.stubGlobal('cancelAnimationFrame',()=>{})
    const sim=createSimulation({airport,seed:'SURFTEST'})
    const nodes=[...surface(sim.state).nodes.values()]
    expect(nodes.filter(n=>n.kind==='STAND')).toHaveLength(100)
    expect(nodes.filter(n=>n.kind==='REMOTE_BAY')).toHaveLength(14)
    const control=createSimulation({airport,seed:'SURFTEST'})
    const ready=sim.state.aircraft.find(a=>a.rampStage==='READY_FOR_PUSHBACK')!
    const push=sim.command(ready.id,'pushback')
    expect(push.ok).toBe(true)
    expect(control.command(ready.id,'pushback')).toEqual(push)
    for(const id of ['A07','HLI00','26L:D8']){
      const before=JSON.stringify(sim.state.aircraft)
      const n=nodes.find(n=>n.id===id)!
      const props:Parameters<typeof Scope>[0]={sim,prefs:{...prefDefaults,theme},selected:'',onSelect(){},view:'airport'}
      stacks=[]
      root=canvas()
      Scope(props)
      let now=500
      const draw=()=>{labels=[];frame(now+=500);expect(stacks.every(x=>x===0)).toBe(true)}
      try{
        draw();draw()
        const k=Math.min(1440/7400,780/4200)
        detailScale=false
        root.handlers.wheel({clientX:720+n.x*k,clientY:780*.512-n.y*k,deltaY:-2200,preventDefault(){}})
        draw()
        expect(detailScale).toBe(true)
        expect(labels).toContain(n.hold??id)
        props.prefs.taxi=false
        draw()
        if(n.hold)expect(labels).toContain(n.hold)
        else expect(labels).not.toContain(id)
        props.view='radar'
        draw();draw()
        expect(labels).not.toContain(id)
      }finally{cleanup()}
      expect(JSON.stringify(sim.state.aircraft)).toBe(before)
      sim.step(35)
      control.step(35)
      expect(sim.state.aircraft).toEqual(control.state.aircraft)
      expect(sim.state.stats).toEqual(control.state.stats)
    }
  })
}

// Invoke the real gameplay input handlers. A pinch or abandoned tap over a
// clearance target must never transmit an instruction to a flight.
it('distinguishes a touch tap from pan, pinch and cancellation and prioritises aircraft',()=>{
  vi.stubGlobal('window',{devicePixelRatio:1})
  vi.stubGlobal('document',{createElement:canvas})
  vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}})
  vi.stubGlobal('requestAnimationFrame',(f:FrameRequestCallback)=>{frame=f;return 1})
  vi.stubGlobal('cancelAnimationFrame',()=>{})
  const sim=createSimulation({airport:'ADLER',seed:'SURFTEST'}),onSelect=vi.fn(),onTaxi=vi.fn()
  const a=sim.state.aircraft.find(a=>a.rampStage==='READY_FOR_PUSHBACK')!
  const props:Parameters<typeof Scope>[0]={sim,prefs:prefDefaults,selected:a.id,onSelect,onTaxi,view:'airport',route:{points:[a],destination:a.stand,via:[],nodeId:a.nodeId,limit:a.nodeId},camera:{preset:0,change:0}}
  stacks=[];root=canvas()
  Scope(props)
  try{
    frame(100);frame(600)
    const k=Math.min(1440/7400,780/4200)
    const x=720+a.x*k,y=780*.512-a.y*k
    const finger=(type:string,id=1,dx=0)=>{
      const e={type,pointerType:'touch',pointerId:id,button:0,clientX:x+dx,clientY:y}
      root.handlers[type](e)
    }
    finger('pointerdown');finger('pointercancel')
    finger('pointerdown');finger('pointerdown',2,25);finger('pointerup',2,25);finger('pointerup')
    finger('pointerdown');finger('pointermove',1,18);finger('pointerup',1,18)
    expect(onSelect).not.toHaveBeenCalled()
    expect(onTaxi).not.toHaveBeenCalled()
    finger('pointerdown');expect(onSelect).not.toHaveBeenCalled()
    finger('pointerup');expect(onSelect).toHaveBeenCalledWith(a.id);expect(onTaxi).not.toHaveBeenCalled()
    const camera=props.camera!
    detailScale=false;camera.change++;Object.assign(camera,{zoom:25})
    frame(1100);expect(detailScale).toBe(true)
    const paints=basePaints;Object.assign(camera,{zoom:1.5});frame(1600)
    expect(basePaints).toBe(paints) // no repeated camera reset
  }finally{cleanup()}
})
