import type { AirportRouteCatalogue } from '../types'

/**
 * Declarative ALDER route/port catalogue for route-aware turnaround timing.
 * ALDER is a fictional coastal hub, so categories are explicit game data
 * rather than derived from real-world geography.
 */
export const ALDER_ROUTE_CATALOGUE: AirportRouteCatalogue = {
  domesticPorts: ['EGLW', 'EGKB', 'EGGW', 'EGPB'],
  intlClosePorts: ['EHAM', 'EBBR', 'EIDW', 'LFPG', 'EDDF', 'EKCH', 'EDDM', 'LEPA', 'LSZH', 'LFOB', 'EHBK'],
  intlFarPorts: ['KJFK', 'OMDB', 'KLAX', 'WSSS', 'VHHH', 'CYYZ'],
  cargoPorts: ['ELLX', 'PANC', 'RKSI', 'KMEM'],
}
