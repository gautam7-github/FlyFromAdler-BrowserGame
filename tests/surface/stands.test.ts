import {afterAll,expect,it,vi} from 'vitest'
import {standActivity} from '../../src/view/canvas/stands'
import type {Aircraft} from '../../src/model/types'

vi.hoisted(()=>vi.stubGlobal('Path2D',class{
  moveTo(){} lineTo(){} quadraticCurveTo(){} addPath(){}
}))
afterAll(()=>vi.unstubAllGlobals())
const flight=(fields:Partial<Aircraft>&{reservedStand?:string;routeDestination?:string})=>fields as Aircraft

it('distinguishes claims, active routing, remote holds and released bays',()=>{
 const arrival=flight({reservedStand:'A'})
 expect(standActivity([arrival],'A').state).toBe('RES')
 expect(standActivity([flight({routeDestination:'B'})],'B').state).toBe('IN')
 expect(standActivity([flight({nodeId:'B',state:'HOLD_AFTER_VACATE'})],'B').state).toBe('WAIT')
 expect(standActivity([flight({...arrival,state:'HANDED_OFF'})],'A')).toEqual({state:'OPEN'})
})
it('prioritizes physical parked traffic over a claim and preserves push occupancy',()=>{
 const claim=flight({reservedStand:'A'})
 const parked=flight({stand:'A',state:'PARKED_AT_STAND'})
 expect(standActivity([claim,parked],'A')).toEqual({flight:parked,state:'TURN'})
 expect(standActivity([flight({...parked,rampStage:'READY_FOR_PUSHBACK'}),claim],'A').state).toBe('READY')
 expect(standActivity([flight({stand:'A',state:'PUSHING_BACK'})],'A').state).toBe('PUSH')
})
