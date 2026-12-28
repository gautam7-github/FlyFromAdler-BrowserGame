import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { averageWind, sampleWind, type WindObservation } from '../../src/model/flight/weather-instrument'

describe('virtual wind instrument', () => {
 it('averages wind vectors across north and excludes samples outside the window', () => {
  const samples:WindObservation[]=[]
  sampleWind(samples,0,{windDir:180,windSpeed:30})
  sampleWind(samples,5,{windDir:350,windSpeed:10})
  sampleWind(samples,125,{windDir:10,windSpeed:10})
  expect(samples).toHaveLength(2)
  const result=averageWind(samples,125)!
  expect(result.direction).toBeCloseTo(0)
  expect(result.speed).toBeCloseTo(9.848)
  expect(result.seconds).toBe(120)
  expect(averageWind(samples,0)).toBeNull()
 })
 it('restores the same instrument history through a replayable rewind', () => {
  const options={airport:'ADLER',mode:'sandbox',difficulty:'practice',seed:'GUST2026',traffic:0} as const
  const sim=createSimulation(options)
  sim.step(91)
  expect(averageWind(sim.state.windObservations,sim.state.time)?.seconds).toBe(90)
  expect(sim.rewind()).toBe(true)
  const reference=createSimulation(options)
  reference.step(61)
  expect(sim.state.windObservations).toEqual(reference.state.windObservations)
 })
})
