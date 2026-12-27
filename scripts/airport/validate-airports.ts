/** Build-time airport audit; automatically validates every registered AirportModule. */
import { pathToFileURL } from 'node:url'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'
import { listAirports } from '../../src/model/airports'
import { EMPTY_ROUTE_CATALOGUE_DATA, validateRouteCatalogue } from '../../src/model/ops/turnaround-policy'

export * from '../../src/controller/airport/validate'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errors: string[] = []
  for (const mod of listAirports()) {
    const data = mod.data as unknown as AirportData
    const problems = validateAirport(data, { facilities: mod.airside.facilities })
    const catalogue = mod.routeCatalogue ?? EMPTY_ROUTE_CATALOGUE_DATA
    const routeProblems = validateRouteCatalogue(catalogue).map(problem => `${data.id}: ${problem}`)
    if (!problems.length && !routeProblems.length) {
      const routeCount =
        catalogue.domesticPorts.length +
        catalogue.intlClosePorts.length +
        catalogue.intlFarPorts.length +
        catalogue.cargoPorts.length
      console.log(
        `${data.id}: ${data.strips.flat().length} runway ends, ${data.graph.nodes.length} graph nodes, ${data.graph.edges.length} directed edges, ${routeCount} route ports validated.`
      )
    }
    errors.push(...problems, ...routeProblems)
  }
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exitCode = 1
  }
}
