/** Build-time airport audit; automatically validates every registered AirportModule. */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'
import { validateAirportTemplateSource } from '../../src/controller/airport/template'
import { listAirports, type AirportModule } from '../../src/model/airports'
import { adlerTemplatePack } from '../../src/model/airports/adler/pack'
import { cedarTemplatePack } from '../../src/model/airports/cedar/pack'
import { validateAirportTemplate, type AirportTemplateFiles } from '../../src/model/airports/template'
import { EMPTY_ROUTE_CATALOGUE_DATA, validateRouteCatalogue } from '../../src/model/ops/turnaround-policy'

export * from '../../src/controller/airport/validate'

const PACK_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*\.json$/

function loadPackFiles(dir: string): AirportTemplateFiles {
  const manifestPath = join(dir, 'airport.json')
  if (!existsSync(manifestPath)) throw new Error(`Missing airport.json in template pack folder "${dir}".`)
  const manifestText = readFileSync(manifestPath, 'utf8')
  const files: AirportTemplateFiles = { 'airport.json': manifestText }
  let parsed: unknown
  try {
    parsed = JSON.parse(manifestText)
  } catch {
    return files
  }
  const refs = parsed && typeof parsed === 'object' ? (parsed as { files?: unknown }).files : undefined
  if (refs && typeof refs === 'object' && !Array.isArray(refs)) {
    for (const value of Object.values(refs as Record<string, unknown>)) {
      if (typeof value !== 'string' || !PACK_FILE_RE.test(value) || value.includes('..')) continue
      const filePath = join(dir, value)
      if (existsSync(filePath)) files[value] = readFileSync(filePath, 'utf8')
    }
  }
  return files
}

function summary(mod: AirportModule): string {
  const data = mod.data as unknown as AirportData
  const catalogue = mod.routeCatalogue ?? EMPTY_ROUTE_CATALOGUE_DATA
  const routeCount =
    catalogue.domesticPorts.length +
    catalogue.intlClosePorts.length +
    catalogue.intlFarPorts.length +
    catalogue.cargoPorts.length
  return `${data.id}: ${data.strips.flat().length} runway ends, ${data.graph.nodes.length} graph nodes, ${data.graph.edges.length} directed edges, ${routeCount} route ports validated.`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const packIdx = args.indexOf('--pack')
  if (packIdx >= 0) {
    const dir = args[packIdx + 1]
    if (!dir) {
      console.error('Usage: npm run validate:airports -- --pack <template-folder>')
      process.exitCode = 1
    } else {
      try {
        const files = loadPackFiles(dir)
        const result = validateAirportTemplateSource(files)
        if (result.module) console.log(`${summary(result.module)} Template pack schema validated.`)
        if (result.errors.length) {
          console.error(result.errors.join('\n'))
          process.exitCode = 1
        }
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err))
        process.exitCode = 1
      }
    }
  } else {
    const errors: string[] = []
    for (const pack of [adlerTemplatePack, cedarTemplatePack]) {
      const builtInPackLabel = pack.manifest.meta.id
      const templateErrors = validateAirportTemplate(pack).map(problem => `${builtInPackLabel}: ${problem}`)
      if (templateErrors.length) errors.push(...templateErrors)
    }
    for (const mod of listAirports()) {
      const data = mod.data as unknown as AirportData
      const problems = validateAirport(data, { facilities: mod.airside.facilities })
      const catalogue = mod.routeCatalogue ?? EMPTY_ROUTE_CATALOGUE_DATA
      const routeProblems = validateRouteCatalogue(catalogue).map(problem => `${data.id}: ${problem}`)
      if (!problems.length && !routeProblems.length) {
        console.log(summary(mod))
      }
      errors.push(...problems, ...routeProblems)
    }
    if (errors.length) {
      console.error(errors.join('\n'))
      process.exitCode = 1
    }
  }
}
