import type { EngineContext, WeatherEngine } from '../context'
import { createWeatherEngine } from '../weather-engine'
import type { Result, Runway, Weather } from '../../types'

/**
 * Tier 2 Modular Domain Engine: EnvironmentEngine
 *
 * Controls Tier 3 Submodular Engines:
 *   - weather      (METAR/ATIS, dynamic wind/gusts/fronts, RVR/LVP, RWYCC)
 *   - runwayConfig (Independent bidirectional 27L/09R & 27R/09L mode & direction control)
 */
export interface EnvironmentEngine {
  readonly weather: WeatherEngine
  readonly runwayConfig: {
    runwayChoices(id: string): string[]
    setRunwayMode(runwayId: string, mode: Runway['active']): Result
    setRunwayDirection(runwayId: string, targetId: string): Result
    changeConfiguration(): Result
    configureWeather(patch: Partial<Weather>): Result
  }
}

export function createEnvironmentEngine(ctx: EngineContext, initialReverse: boolean): EnvironmentEngine {
  const weather = createWeatherEngine(ctx, initialReverse)

  const runwayConfig = {
    runwayChoices: weather.runwayChoices,
    setRunwayMode: (runwayId: string, mode: Runway['active']) => {
      const res = weather.setRunwayMode(runwayId, mode)
      if (res.ok) ctx.bus.emit('RUNWAY_CONFIG_CHANGED', { config: ctx.s.config })
      return res
    },
    setRunwayDirection: (runwayId: string, targetId: string) => {
      const res = weather.setRunwayDirection(runwayId, targetId)
      if (res.ok) ctx.bus.emit('RUNWAY_CONFIG_CHANGED', { config: ctx.s.config })
      return res
    },
    changeConfiguration: () => {
      const res = weather.changeConfiguration()
      if (res.ok) ctx.bus.emit('RUNWAY_CONFIG_CHANGED', { config: ctx.s.config })
      return res
    },
    configureWeather: (patch: Partial<Weather>) => weather.configureWeather(patch),
  }

  return {
    weather,
    runwayConfig,
  }
}
