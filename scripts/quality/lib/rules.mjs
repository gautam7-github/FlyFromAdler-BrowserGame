/**
 * Single source of truth for workspace architecture rules, skill hints,
 * barrel files, and task-to-file routes shared across quality harness scripts.
 */

export const MODEL_INDEX_WARN_LINES = 120
export const MODEL_INDEX_MAX_LINES = 250

export const DEFAULT_DIST_BUDGET_BYTES = 2_500_000
export const INFO_PAGE_NAMES = ['architecture', 'build-airport', 'features', 'how-to-play', 'privacy']
export const HEAVY_GAME_CHUNK_RE = /rapier-physics|model-engine|view-canvas|svg-assets/
export const HEAVY_GAME_IMPORT_RE = /rapier2d|(?:\.\.\/)+(?:model\/engines|view\/canvas)|^src\/(?:model\/engines|view\/canvas)\//

export const BARREL_FILES = new Set([
  'src/model/index.ts',
  'src/model/engines/index.ts',
  'src/model/airports/index.ts',
  'src/model/airports/adler/index.ts'
])

export const SKILL_HINTS = [
  { match: /brain\/(index|event-bus|realism-enforcer|plane-brain)\.ts/i, skills: ['engine-airport-brain'] },
  { match: /arrivals-engine|arrival-queue|flight\/arrival/i, skills: ['engine-arrivals'] },
  { match: /departures-engine|01-airspace\/flight-deck-flow-sub/i, skills: ['engine-departures'] },
  { match: /surface-engine|surface\/rails|taxi-turn-fillet|blocker-diagnostics|exit-availability/i, skills: ['engine-surface'] },
  { match: /gse-engine|gse-roles|gse-physics|vehicle-kinematics/i, skills: ['engine-gse'] },
  { match: /surface\/airside|engines\/surface\/index/i, skills: ['engine-airside'] },
  { match: /engines\/gate\/|03-gate-turnaround\//i, skills: ['engine-gate'] },
  { match: /airport-ops-engine|ops\/timetable|model\/realism\//i, skills: ['engine-airport-ops'] },
  { match: /landside-engine|people-flow/i, skills: ['engine-landside'] },
  { match: /weather-engine|winter-deicing-sub|weather-instrument/i, skills: ['engine-weather'] },
  { match: /comms-engine|vhf-radio|audio\/audio/i, skills: ['engine-comms'] },
  { match: /safety-engine|flight\/safety/i, skills: ['engine-safety'] },
  { match: /session-engine|secureSave/i, skills: ['engine-session'] },
  { match: /brain\/tcas/i, skills: ['engine-tcas'] },
  { match: /physics-world|flight\/physics/i, skills: ['engine-physics'] },
  { match: /flight-trace-engine/i, skills: ['engine-flight-trace'] },
  { match: /mece-domains|orchestrators\/|engine-registry|orchestrator-registry|engines\/(0[1-9]|1[0-3])-/i, skills: ['engine-mece-domains'] },
  { match: /taxi|rails|hold|fillet|surface-engine/i, skills: ['taxiway-direction-contract', 'taxiway-hold-geometry', 'taxiway-node-signs', 'taxiway-route-overlay', 'taxiway-runway-access', 'taxiway-stroke-layers', 'surface-graph-authoring', 'surface-clearance-regression'] },
  { match: /stand|gate|jetbridge|vdgs|igom|pushback|gse/i, skills: ['stand-apron-detail', 'stand-arrival-recycle', 'stand-compatibility', 'stand-local-frame', 'stand-pushback-envelope', 'stand-state-derive'] },
  { match: /adler|alder|airport|chart|layout-types|template\//i, skills: ['airport-chart-provenance', 'surface-schematic-disclosure'] },
  { match: /view\/canvas|Scope\.tsx|day-night|lod/i, skills: ['surface-canvas-hidpi', 'surface-lod-budget', 'surface-night-contrast', 'surface-mobile-hit-targets'] },
  { match: /view\/ui|view\/components|src\/pages\/|styles\//i, skills: ['improve-ui', 'ui-ux-pro-max', 'surface-mobile-hit-targets'] },
  { match: /model\/(brain|engines|flight|realism)/i, skills: ['realism-guardrails', 'plan-build-modes'] },
  { match: /service-worker|verify-build|offline/i, skills: ['surface-offline-doubleclick', 'surface-hosted-upgrade', 'surface-release-audit'] }
]

export const TASK_ROUTES = [
  ['Boot / sim kernel / orchestration', ['src/main.tsx', 'src/model/index.ts', 'src/model/brain/index.ts'], ['tests/engines/engines.test.ts']],
  ['MECE registry & saga orchestrators', ['src/model/engines/mece-domains.ts', 'src/model/brain/engine-registry.ts', 'src/model/brain/orchestrator-registry.ts', 'src/model/engines/orchestrators/index.ts'], ['tests/engines/mece-architecture.test.ts']],
  ['Commands / veto / shift loop', ['src/model/engines/session-engine.ts', 'src/controller/core.ts'], ['tests/legacy/sim.test.ts']],
  ['Taxi / rails / holds / fillets', ['src/model/engines/surface-engine.ts', 'src/model/surface/rails.ts', 'src/model/surface/taxi-turn-fillet.ts', 'src/model/surface/blocker-diagnostics.ts'], ['tests/legacy/cold-surface-control.test.ts', 'tests/realism/taxi-turn-fillet.test.ts']],
  ['Pushback / tug / GSE / people pools', ['src/model/engines/gse-engine.ts', 'src/model/surface/gse-roles.ts', 'src/model/surface/gse-physics.ts', 'src/model/surface/people-flow.ts', 'src/model/surface/vehicle-kinematics.ts'], ['tests/engines/gse-engine.test.ts', 'tests/realism/people-and-ground-ops.test.ts', 'tests/realism/ground-loop.test.ts']],
  ['Arrivals / queue / go-around', ['src/model/engines/arrivals-engine.ts', 'src/model/ops/arrival-queue.ts', 'src/model/flight/arrival.ts', 'src/model/realism/cap413-arrivals.ts'], ['tests/legacy/cold-arrivals.test.ts', 'tests/realism/arrival-queue.test.ts']],
  ['Departures / flight deck / de-icing', ['src/model/engines/departures-engine.ts', 'src/model/engines/airspace/index.ts', 'src/model/engines/01-airspace/flight-deck-flow-sub.ts', 'src/model/engines/08-airfield-integrity/winter-deicing-sub.ts'], ['tests/ops/airborne-vectors.test.ts']],
  ['Stands / gates / jetbridges / IGOM', ['src/model/engines/gate/index.ts', 'src/model/engines/gate/jetbridge-sub-engine.ts', 'src/model/engines/03-gate-turnaround/turnaround-igom-sub.ts', 'src/model/engines/03-gate-turnaround/vdgs-marshalling-sub.ts'], ['tests/engines/gate-engine.test.ts']],
  ['Landside roads / shuttles / parking', ['src/model/engines/landside-engine.ts', 'src/view/canvas/landside.ts', 'src/model/airports/adler/compat/landside.ts', 'src/model/airports/layout-types.ts'], ['tests/engines/landside-engine.test.ts']],
  ['Weather / wind / night shift', ['src/model/engines/weather-engine.ts', 'src/model/flight/weather-instrument.ts', 'src/view/canvas/day-night.ts'], ['tests/surface/cold-wind.test.ts', 'tests/ui/night-propagation.test.ts']],
  ['VHF radio / audio / comms', ['src/model/engines/comms-engine.ts', 'src/controller/audio/vhf-radio.ts', 'src/controller/audio/audio.ts'], ['tests/engines/vhf-radio.test.ts']],
  ['Safety / wake / incidents / TCAS', ['src/model/engines/safety-engine.ts', 'src/model/brain/tcas.ts', 'src/model/flight/safety.ts'], ['tests/legacy/ops-safety.test.ts', 'tests/realism/tcas.test.ts', 'tests/realism/physical-realism-guardrails.test.ts']],
  ['Timetable / schedules / init traffic', ['src/model/ops/timetable.ts', 'src/model/ops/init-traffic.ts'], ['tests/ops/timetable.test.ts', 'tests/engines/init-traffic.test.ts']],
  ['Airports (template packs / ADLER custom pack)', ['src/model/airports/registry.ts', 'src/model/airports/template/index.ts', 'src/model/airports/adler/pack/pack.ts', 'src/model/airports/layout-types.ts', 'src/controller/airport/template.ts', 'src/controller/airport/validate.ts'], ['tests/airports/adler-estuary.test.ts', 'tests/airports/airport-template.test.ts']],
  ['Rapier physics / plane brain', ['src/model/brain/physics-world.ts', 'src/model/brain/plane-brain.ts'], ['tests/engines/rapier-physics.test.ts', 'tests/realism/plane-brain.test.ts']],
  ['Canvas scope / stands / models', ['src/view/canvas/Scope.tsx', 'src/view/canvas/map.ts', 'src/view/canvas/stands.ts', 'src/view/canvas/taxiways.ts', 'src/view/canvas/terminals.ts', 'src/view/canvas/aircraft-models.ts', 'src/view/canvas/vehicle-models.ts'], ['tests/view/adler-visual-invariants.test.ts']],
  ['HUD / strips / toolbar / console', ['src/view/components/Game.tsx', 'src/view/components/Chrome.tsx', 'src/view/ui/AlderActionConsole.tsx', 'src/view/ui/AlderStripRail.tsx', 'src/view/ui/AlderToolbar.tsx'], ['tests/ui/ui-compliance.test.tsx', 'tests/ui/action-console-ux.test.tsx']],
  ['Info & guide pages (one folder per page)', ['src/pages/architecture/index.tsx', 'src/pages/build-airport/index.tsx', 'src/pages/features/index.tsx', 'src/pages/how-to-play/index.tsx', 'src/pages/privacy/index.tsx', 'src/pages/shared/InfoDocLayout.tsx', 'src/controller/siteInfo.ts', 'src/controller/airportGuide.ts', 'src/view/styles/info-pages.css'], ['tests/ui/info-pages.test.tsx']],
  ['Styles / layout / tokens', ['src/view/styles/alder-v3.css', 'src/view/styles/workstation.css', 'src/view/styles/airport-profile.css', 'src/view/ui/tokens.ts'], ['tests/ui/ui-compliance.test.tsx']],
  ['Save / URL state / preferences', ['src/controller/core.ts', 'src/controller/urlState.ts'], ['tests/engines/save-restore.test.ts', 'tests/controller/url-state.test.ts']],
  ['Quality harness & repo map', ['scripts/quality/gate.mjs', 'scripts/quality/guardrails.mjs', 'scripts/quality/build-repo-map.mjs', 'scripts/quality/bundle-check.mjs', 'scripts/quality/lib/rules.mjs'], ['tests/quality/harness.test.ts']]
]

/**
 * Return AGENTS.md architecture rules triggered by a workspace-relative path.
 */
export function getRulesForPath(relPath) {
  const rules = []
  if (relPath.startsWith('src/model/')) {
    rules.push('src/model/ DOM-free & deterministic (no Math.random/Date.now/React)')
  }
  if (relPath.startsWith('src/view/canvas/')) {
    rules.push('src/view/canvas/ read-only on SimState (no components/ or ui/ imports)')
  }
  if (relPath === 'src/model/index.ts') {
    rules.push(`Keep src/model/index.ts thin (warn >${MODEL_INDEX_WARN_LINES}L, error >${MODEL_INDEX_MAX_LINES}L)`)
  }
  if (/^src\/pages\/(?:architecture|build-airport|features|how-to-play|privacy|shared)\//.test(relPath)) {
    rules.push('Info pages must not import Rapier2D, src/model/engines/, or src/view/canvas/')
  }
  if (/^src\/model\/engines\/(?:0[1-9]|1[0-3])-/.test(relPath)) {
    rules.push('MECE domain modules must not import sibling domains or orchestrators')
  }
  if (relPath.startsWith('src/model/engines/orchestrators/')) {
    rules.push('Orchestrators must never mutate SimState directly')
  }
  if (relPath.endsWith('.css')) {
    rules.push('No new !important or duplicate CSS selectors')
  }
  if (relPath.includes('/airports/')) {
    rules.push('Airport data declarative; verify with npm run validate:airports')
  }
  return rules
}

/**
 * Return matching .agents/skills/ names for a workspace-relative path.
 */
export function getSkillsForPath(relPath, availableSkills = null) {
  const isSrc = relPath.startsWith('src/')
  const isBuildOrOffline = /service-worker|verify-build|offline/.test(relPath)
  if (!isSrc && !isBuildOrOffline) return []
  const hits = new Set()
  for (const hint of SKILL_HINTS) {
    if (!hint.match.test(relPath)) continue
    for (const sk of hint.skills) {
      if (!availableSkills || availableSkills.includes(sk)) hits.add(sk)
    }
  }
  return [...hits].sort()
}

/**
 * Match a free-text query against TASK_ROUTES.
 */
export function matchTaskRoutes(query) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return []
  const tokens = q.split(/\s+/).filter(Boolean)
  const scored = []
  for (const [task, files, tests] of TASK_ROUTES) {
    const haystack = `${task} ${files.join(' ')} ${tests.join(' ')}`.toLowerCase()
    if (!tokens.every(tok => haystack.includes(tok))) continue
    const titleHit = tokens.filter(tok => task.toLowerCase().includes(tok)).length
    scored.push({ task, files, tests, score: titleHit * 10 + (task.toLowerCase().includes(q) ? 20 : 0) })
  }
  return scored
    .sort((a, b) => b.score - a.score || a.task.localeCompare(b.task))
    .map(({ task, files, tests }) => ({ task, files, tests }))
}
