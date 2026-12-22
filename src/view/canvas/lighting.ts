/** Relative brightness of independently adjustable schematic light circuits. */
export const lightCircuits = [
 ['approachLights','Approach and threshold identifiers'],
 ['runwayLights','Runway edge and touchdown'],
 ['papiLights','PAPI'],
 ['taxiLights','Taxiway centreline and edge'],
] as const
export type LightCircuit = typeof lightCircuits[number][0]
export function lightLevel(value:number|undefined) {
 return Number.isFinite(value)?Math.min(5,Math.max(1,Math.round(value!))):3
}
export function lightIntensity(value:number|undefined) {
 const step=lightLevel(value)
 return {step,alpha:[.23,.40,.65,.83,1][step-1]!,size:[.75,.87,1,1.14,1.30][step-1]!}
}
