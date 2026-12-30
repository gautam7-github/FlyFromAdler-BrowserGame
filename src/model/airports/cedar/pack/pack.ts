import manifest from './airport.json'
import runways from './airfield/runways.json'
import graph from './airfield/graph.json'
import airside from './airfield/airside.json'
import visuals from './visuals/visuals.json'
import procedures from './operations/procedures.json'
import traffic from './operations/traffic.json'
import routes from './operations/routes.json'
import type { AirportDataset, AirportModule } from '../../types'
import type { AirportTemplateFiles } from '../../template'
import { buildAirportFromTemplate, parseAirportTemplate } from '../../template'

/** File-map bundle of the built-in CEDAR single-runway template pack. */
export const CEDAR_TEMPLATE_FILES: AirportTemplateFiles = {
  'airport.json': manifest,
  'airfield/runways.json': runways,
  'airfield/graph.json': graph,
  'airfield/airside.json': airside,
  'operations/procedures.json': procedures,
  'operations/traffic.json': traffic,
  'operations/routes.json': routes,
  'visuals/visuals.json': visuals,
}

export const cedarTemplatePack = parseAirportTemplate(CEDAR_TEMPLATE_FILES)

/** Built-in playable single-runway airport module (Cedar Quay Regional Airport). */
export const cedarAirport: AirportModule = buildAirportFromTemplate(cedarTemplatePack)

/** Returns a fresh clone of the built CEDAR dataset. */
export function buildCedarDataset(): AirportDataset {
  return structuredClone(cedarAirport.data)
}
