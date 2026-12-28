import type { AirportRouteCatalogue } from '../../types'
import { adlerTemplatePack } from '../pack'

/**
 * Declarative ADLER route/port catalogue for route-aware turnaround timing,
 * loaded from routes.json.
 */
export const ADLER_ROUTE_CATALOGUE: AirportRouteCatalogue = adlerTemplatePack.routes!.routeCatalogue
