import { describe, expect, it } from 'vitest'
import { quadraticRadius, validateAirport, type AirportData } from '../../scripts/airport/validate-airports'
import { alderAirport } from '../../src/model'

const alderData = alderAirport.data as unknown as AirportData

const mutate=(data:AirportData,fn:(graph:AirportData['graph'])=>void)=>{
  const bad=structuredClone(data)
  fn(bad.graph)
  return validateAirport(bad).join('\n')
}

describe('FRAGO-01 graph audit',()=>{
  for(const data of [alderData]){
    it(data.id+' permits only validated layouts',()=>{
      expect(validateAirport(data, { facilities: alderAirport.airside.facilities })).toEqual([])
    })
    it(data.id+' rejects missing pushback or a pushback without onward taxilane',()=>{
      expect(mutate(data,g=>{g.edges.splice(g.edges.findIndex(e=>e.kind==='PUSHBACK_ARC'),1)})).toMatch(/dedicated pushback arc/)
      expect(mutate(data,g=>{
        const p=g.edges.find(e=>e.kind==='PUSHBACK_ARC')!
        g.edges=g.edges.filter(e=>!(e.kind==='TAXILANE'&&e.source===p.target))
      })).toMatch(/pushback does not lead to a taxilane/)
    })
    it(data.id+' rejects detached or off-centreline holds',()=>{
      expect(mutate(data,g=>{
        const h=g.nodes.find(n=>n.kind==='HOLD_SHORT')!
        g.edges=g.edges.filter(e=>!(e.kind==='TAXIWAY'&&e.target===h.id))
      })).toMatch(/hold missing incoming taxiway/)
      expect(mutate(data,g=>{
        const h=g.nodes.find(n=>n.kind==='HOLD_SHORT')!
        g.edges=g.edges.filter(e=>!(e.source===h.id&&['RWY_ENTRY','RWY_CROSSING'].includes(e.kind)))
      })).toMatch(/hold missing runway entry or crossing/)
      expect(mutate(data,g=>{
        const h=g.nodes.find(n=>n.kind==='HOLD_SHORT')!
        Object.assign(h,data.strips.flat().find(r=>r.id===h.runway)!.start)
      })).toMatch(/inside or beyond assigned runway protection/)
    })
    it(data.id+' rejects disconnected directed components even when each edge has valid endpoints',()=>{
      expect(mutate(data,g=>{
        g.nodes.push({id:'UNUSED1',kind:'TAXI_JUNCTION',x:0,y:0},{id:'UNUSED2',kind:'TAXI_JUNCTION',x:40,y:0})
        for(const [source,target] of [['UNUSED1','UNUSED2'],['UNUSED2','UNUSED1']]){
          g.edges.push({id:'LINK:'+source,kind:'TAXIWAY',source,target,name:'C',length:40,maxSpan:36,speedKt:20,oneWay:true})
        }
      })).toMatch(/edge disconnected from active runway LINK:UNUSED/)
    })
    it(data.id+' rejects undersized physical fillets, not just metadata',()=>{
      expect(mutate(data,g=>{
        const arc=g.edges.find(e=>e.kind==='PUSHBACK_ARC')!
        const node=g.nodes.find(n=>n.id===arc.source)!
        const target=g.nodes.find(n=>n.id===arc.target)!
        const d=Math.hypot(target.x-node.x,target.y-node.y)
        arc.control={x:node.x+(target.y-node.y)/d,y:node.y-(target.x-node.x)/d}
      })).toMatch(/fillet radius .* below/)
    })
    it(data.id+' rejects unsupported node tiers, sharp rolling joins, and capacity bottlenecks',()=>{
      expect(mutate(data,g=>{g.nodes[0].kind='UNMAPPED'})).toMatch(/invalid node/)
      expect(mutate(data,g=>{for(const n of g.nodes)n.stopTurn=false})).toMatch(/unfilleted rolling junction/)
      expect(mutate(data,g=>{
        const wide=g.nodes.find(n=>n.kind==='STAND'&&n.maxCode==='F')!
        const releases=g.edges.filter(e=>e.source===wide.id&&e.kind==='PUSHBACK_ARC').map(e=>e.target)
        for(const e of g.edges)if(releases.includes(e.source))e.maxSpan=36
      })).toMatch(/no code F departure route/)
    })
    it(data.id+' rejects broken direction flags and taxilane speed',()=>{
      const problems=mutate(data,g=>{
        const e=g.edges.find(e=>e.kind==='TAXILANE')!
        e.oneWay=false;e.speedKt=20
      })
      expect(problems).toMatch(/missing direction/)
      expect(problems).toMatch(/taxilane above 12 knots/)
    })
  }
  it('checks the tail of every permitted type at each post-runway stop',()=>{
    const r=alderData.strips.flat().find(r=>r.id==='08L')!
    const problems=mutate(alderData,g=>{
      const exit=g.edges.find(e=>e.kind==='RWY_EXIT'&&e.runway===r.id)!
      const stop=g.nodes.find(n=>n.id===exit.target)!
      stop.y+=100
    })
    expect(problems).toMatch(/tail clearance below 110 m/)
  })
  it('rejects a runway crossing disguised as a normal taxiway',()=>{
    const problems=mutate(alderData,g=>{
      g.nodes.push(
        {id:'BAD_N',kind:'TAXI_JUNCTION',x:0,y:1400,stopTurn:true},
        {id:'BAD_S',kind:'TAXI_JUNCTION',x:0,y:1200,stopTurn:true},
      )
      g.edges.push({id:'BAD_CROSS',kind:'TAXIWAY',source:'BAD_N',target:'BAD_S',name:'X',length:200,maxSpan:80,speedKt:20,oneWay:true})
    })
    expect(problems).toMatch(/unprotected crossing of 08L/)
  })
  it('detects a tight interior bend and a reversed tangent cusp',()=>{
    expect(quadraticRadius({x:0,y:0},{x:10,y:0},{x:10,y:10})).toBeCloseTo(10/Math.sqrt(2),8)
    expect(quadraticRadius({x:0,y:0},{x:50,y:0},{x:25,y:0})).toBe(0)
  })
})
