/** Build-time airport audit; automatically validates every registered AirportModule. */
import { pathToFileURL } from 'node:url'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'
import { listAirports } from '../../src/model/airports'

export * from '../../src/controller/airport/validate'

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errors: string[] = []
  for (const mod of listAirports()) {
    const data = mod.data as unknown as AirportData
    const problems = validateAirport(data, { facilities: mod.airside.facilities })
    if (!problems.length) {
      console.log(
        `${data.id}: ${data.strips.flat().length} runway ends, ${data.graph.nodes.length} graph nodes, ${data.graph.edges.length} directed edges validated.`
      )
    }
    errors.push(...problems)
  }
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exitCode = 1
  }
}
