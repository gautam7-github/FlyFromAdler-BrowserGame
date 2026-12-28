import manifest from './airport.json'
import runways from './airfield/runways.json'
import graph from './airfield/graph.json'
import airside from './airfield/airside.json'
import landside from './landside/landside.json'
import visuals from './visuals/visuals.json'
import procedures from './operations/procedures.json'
import traffic from './operations/traffic.json'
import routes from './operations/routes.json'
import type { AirportDataset, AirportModule } from '../../types'
import type { AirportTemplateFiles } from '../../template'
import { buildAirportFromTemplate, parseAirportTemplate } from '../../template'

/** File-map bundle of the built-in ADLER template pack (also used by validation tooling). */
export const ADLER_TEMPLATE_FILES: AirportTemplateFiles = {
  'airport.json': manifest,
  'airfield/runways.json': runways,
  'airfield/graph.json': graph,
  'airfield/airside.json': airside,
  'operations/procedures.json': procedures,
  'operations/traffic.json': traffic,
  'operations/routes.json': routes,
  'landside/landside.json': landside,
  'visuals/visuals.json': visuals,
}

export const adlerTemplatePack = parseAirportTemplate(ADLER_TEMPLATE_FILES)

/** Built-in playable airport module, constructed from the declarative template pack. */
export const adlerAirport: AirportModule = buildAirportFromTemplate(adlerTemplatePack)

/** Backwards-compatible factory returning a fresh clone of the built ADLER dataset. */
export function buildAdlerDataset(): AirportDataset {
  return structuredClone(adlerAirport.data)
}
