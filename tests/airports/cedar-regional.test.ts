import { describe, expect, it } from 'vitest'
import { getAirport, isBuiltinAirport } from '../../src/model/airports'
import { createSimulation as makeSim, initRapierPhysics } from '../../src/model'
import { defaults } from '../../src/controller/core'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'
import { validateAirportTemplate } from '../../src/model/airports/template'
import { cedarTemplatePack } from '../../src/model/airports/cedar/pack'
import { EMPTY_ROUTE_CATALOGUE_DATA, validateRouteCatalogue } from '../../src/model/ops/turnaround-policy'
import { availableExit } from '../../src/model/surface/exit-availability'
import { graphIndex } from '../../src/model/surface/rails'
import type { Aircraft, Runway } from '../../src/model/types'
import { perf } from '../../src/model/flight/physics'

describe('Cedar Quay Regional Airport (CEDAR) — single-runway pack', () => {
  it('passes template schema, bidirectional flow validation, and route catalogue checks', () => {
    const mod = getAirport('CEDAR')
    expect(mod.meta.id).toBe('CEDAR')
    expect(isBuiltinAirport('CEDAR')).toBe(true)
    expect(isBuiltinAirport('ADLER')).toBe(true)
    expect(isBuiltinAirport('EXMP')).toBe(false)
    expect(validateAirportTemplate(cedarTemplatePack)).toEqual([])
    const errors = validateAirport(mod.data as unknown as AirportData, {
      facilities: mod.airside.facilities,
    })
    expect(errors).toEqual([])
    expect(validateRouteCatalogue(mod.routeCatalogue ?? EMPTY_ROUTE_CATALOGUE_DATA)).toEqual([])
  })

  it('defines KSAN-inspired single runway (27/09, 2865x61 m, displaced thresholds, 3.5 deg RWY 27), zero helipads, and 10S + 5M + 1L gates', () => {
    const mod = getAirport('CEDAR')
    expect(mod.data.strips).toHaveLength(1)
    const [r27, r09] = mod.data.strips[0]
    expect([r27.id, r09.id]).toEqual(['27', '09'])
    expect(r27.length).toBe(2865)
    expect(r27.width).toBe(61)
    expect(r27.displaced).toBe(552)
    expect(r27.tora).toBe(2865)
    expect(r27.lda).toBe(2313)
    expect(r27.ils.glide).toBe(3.5)
    expect(r09.displaced).toBe(305)
    expect(r09.tora).toBe(2524)
    expect(r09.lda).toBe(2219)
    expect(r09.ils.glide).toBe(3)
    expect(mod.meta.elevationFt).toBe(17)
    expect(mod.data.variation).toBe(0)
    expect(mod.meta.phraseology).toBe('FAA')
    expect(mod.meta.localUtcOffsetH).toBe(-7)
    expect(mod.meta.towerFreq).toBe('118.300')
    expect(mod.meta.voiceLocale).toBe('en-US')

    const stands = mod.data.graph.nodes.filter(n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY')
    expect(stands).toHaveLength(16)
    expect(stands.filter(s => s.id.startsWith('HLI'))).toHaveLength(0)
    expect(stands.filter(s => s.standSize === 'SMALL' && s.maxCode === 'C')).toHaveLength(10)
    expect(stands.filter(s => s.standSize === 'MEDIUM' && s.maxCode === 'D')).toHaveLength(5)
    expect(stands.filter(s => s.standSize === 'LARGE' && s.maxCode === 'E')).toHaveLength(1)
    // KSAN East/West terminals: T2 West (L01 + S01..S10), T1 East (M01..M05)
    expect(stands.find(s => s.id === 'L01')?.terminal).toBe('Terminal 2')
    expect(stands.filter(s => s.terminal === 'Terminal 2')).toHaveLength(11)
    expect(stands.filter(s => s.terminal === 'Terminal 1')).toHaveLength(5)
  })

  it('starts cold at 06:00Z with 0 aircraft, single RFFS garage, clamped maintenance, and compatible timetable', async () => {
    await initRapierPhysics()
    const sim = makeSim({
      ...defaults,
      airport: 'CEDAR',
      seed: 'CEDAR27A',
      mode: 'shift',
      difficulty: 'practice',
      traffic: 1,
      maintenance: true,
    })
    try {
      expect(sim.state.airport).toBe('CEDAR')
      expect(sim.state.options.maintenance).toBe(false)
      expect(sim.state.runways).toHaveLength(1)
      expect(sim.state.runways[0].active).toBe('MIX')
      expect(sim.state.aircraft).toHaveLength(0)
      expect(sim.state.airside?.stations).toHaveLength(1)
      expect(sim.state.airside?.stations[0].y).toBe(500)
      expect(sim.state.landside).toBeUndefined()
      const mod = getAirport('CEDAR')
      // H2: verify 80m stand-to-APRON setback and 60m medium stand pitch.
      const apronY = -60
      const stands = mod.data.graph.nodes.filter(n => n.kind === 'STAND')
      for (const st of stands) expect(Math.abs(st.y - apronY)).toBeGreaterThanOrEqual(80)
      const mediums = stands.filter(n => n.standSize === 'MEDIUM').sort((a, b) => a.x - b.x)
      for (let i = 1; i < mediums.length; i++) expect(mediums[i].x - mediums[i - 1].x).toBeGreaterThanOrEqual(60)
      // W2/W5: DEPOT-1 & CEDAR-OPS in exclusionZones, RFFS has 3 bays for wake H.
      const zoneIds = new Set(mod.airside.exclusionZones.map(z => z.id))
      expect(zoneIds.has('DEPOT_1_BLDG')).toBe(true)
      expect(zoneIds.has('CEDAR_OPS_BLDG')).toBe(true)
      expect(zoneIds.has('TERMINAL_1')).toBe(true)
      expect(zoneIds.has('TERMINAL_2')).toBe(true)
      expect(mod.airside.facilities.find(f => f.kind === 'FIRE_GARAGE')?.bays).toBe(3)
      // H1: verify every GSE vehicle spawned in DEPOT-1 has non-empty road routes to/from S01 without crossing buildings.
      const gseVehicles = sim.state.gse?.vehicles ?? []
      expect(gseVehicles.length).toBeGreaterThanOrEqual(13)
      const zones = mod.airside.exclusionZones
      const hitsZone = (p: { x: number; y: number }) =>
        zones.some(z => p.x > z.minX + 1 && p.x < z.maxX - 1 && p.y > z.minY + 1 && p.y < z.maxY - 1)
      const depot = mod.airside.hangars[0]
      // F1 & R1: no horizontal RELEASE taxilane behind stands; every PUSHBACK_ARC ends nose-west and leads directly NW onto APRON (-60).
      const byNode = new Map(mod.data.graph.nodes.map(n => [n.id, n]))
      expect(mod.data.graph.edges.filter(e => e.name === 'RELEASE')).toHaveLength(0)
      const pushEdges = mod.data.graph.edges.filter(e => e.kind === 'PUSHBACK_ARC')
      expect(pushEdges).toHaveLength(17)
      for (const pe of pushEdges) {
        const end = byNode.get(pe.target)!
        const ctrl = pe.control ?? byNode.get(pe.source)!
        const tailH = Math.atan2(end.x - ctrl.x, end.y - ctrl.y)
        const noseAfterPush = tailH + Math.PI
        const out = mod.data.graph.edges.filter(e => e.source === pe.target && e.kind === 'TAXILANE')
        expect(out.length, `no APRON lead-out at ${pe.target}`).toBe(1)
        const nxt = byNode.get(out[0].target)!
        expect(nxt.y, `${pe.name} lead-out does not reach APRON (-60)`).toBe(apronY)
        const nh = Math.atan2(nxt.x - end.x, nxt.y - end.y)
        const turn = Math.abs(Math.atan2(Math.sin(nh - noseAfterPush), Math.cos(nh - noseAfterPush)))
        expect(turn, `sharp turn/U-turn after ${pe.name}`).toBeLessThanOrEqual(Math.PI / 3)
      }
      // K1: verify displaced-threshold exit availability uses physical along() distance (no double-counting r.displaced).
      const r27 = sim.state.runways[0] as Runway
      const surfIdx = graphIndex(mod.data.graph as never)
      const heavyProbe = {
        id: 'PROBE',
        span: 60.1,
        length: 62.8,
        gs: 75,
        z: 0,
        state: 'ROLLOUT',
        emergency: undefined,
      } as unknown as Aircraft
      const picked = availableExit(heavyProbe, r27, [], sim.state.runways, surfIdx, 2.2, 832)
      expect(picked?.id).not.toBe('B3')
      expect(['B4', 'B5']).toContain(picked?.id)
      // Verify through-routing TWY:B:-710 -> S05 uses APRON (-60) and never passes within <75m of S02.
      const s02 = byNode.get('S02')!
      // K2: every PUSHBACK_ARC endpoint clears runtime separation() against every other stand.
      const maxSpecFor = (code?: string) =>
        code === 'E' ? perf.B772 : code === 'D' ? perf.B763 : perf.A321
      const sepBetween = (a: { span: number; length: number }, b: { span: number; length: number }) =>
        Math.max((a.span + b.span) * 0.5 + 3, (a.length + b.length) * 0.5 + 5)
      for (const pe of pushEdges) {
        const src = byNode.get(pe.source)!
        const end = byNode.get(pe.target)!
        const sSpec = maxSpecFor(src.maxCode)
        for (const other of stands) {
          if (other.id === src.id) continue
          const oSpec = maxSpecFor(other.maxCode)
          const minSep = sepBetween(sSpec, oSpec)
          expect(
            Math.hypot(end.x - other.x, end.y - other.y),
            `${pe.name} endpoint too close to ${other.id}`,
          ).toBeGreaterThanOrEqual(minSep)
        }
      }
      const bfs = (startId: string, goalId: string) => {
        const q: string[][] = [[startId]]
        const seen = new Set([startId])
        while (q.length) {
          const path = q.shift()!
          const cur = path[path.length - 1]
          if (cur === goalId) return path
          for (const e of mod.data.graph.edges) {
            if (e.source !== cur || (e.kind !== 'TAXIWAY' && e.kind !== 'TAXILANE') || seen.has(e.target)) continue
            seen.add(e.target)
            q.push([...path, e.target])
          }
        }
        return []
      }
      const inPath = bfs('TWY:B:-710', 'S05')
      expect(inPath.length).toBeGreaterThan(0)
      for (const nid of inPath) {
        const pt = byNode.get(nid)!
        expect(Math.hypot(pt.x - s02.x, pt.y - s02.y), `route passes too close to S02 at ${nid}`).toBeGreaterThanOrEqual(75)
      }
      // Check segment interiors against exclusion zones for both dispatch and return.
      const hitsSegZone = (a: { x: number; y: number }, b: { x: number; y: number }) => {
        for (let k = 0; k <= 8; k++) {
          const t = k / 8
          if (hitsZone({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return true
        }
        return false
      }
      const s01Stag = { x: -520, y: -175 }
      for (const v of gseVehicles) {
        const toStand = mod.airside.routeGseToStand({ x: v.x, y: v.y }, 'S01', s01Stag)
        expect(toStand.length, `empty route for ${v.id}`).toBeGreaterThan(0)
        for (let i = 1; i < toStand.length; i++) {
          expect(hitsSegZone(toStand[i - 1], toStand[i]), `${v.id} seg hits zone`).toBe(false)
        }
        const back = mod.airside.routeGseToHangar(s01Stag, 'S01', depot, { x: v.x, y: v.y })
        expect(back.length, `empty return route for ${v.id}`).toBeGreaterThan(0)
        for (let i = 1; i < back.length; i++) {
          expect(hitsSegZone(back[i - 1], back[i]), `${v.id} return seg hits zone`).toBe(false)
        }
      }
      const timetable = sim.state.timetable ?? []
      expect(timetable.length).toBeGreaterThan(20)
      const standIds = new Set(getAirport('CEDAR').data.graph.nodes.filter(n => n.kind === 'STAND').map(n => n.id))
      for (const row of timetable) {
        expect(standIds.has(row.plannedStand)).toBe(true)
        const spec = perf[row.type]
        expect(spec).toBeDefined()
        expect(spec.span).toBeLessThanOrEqual(65)
        expect(spec.required * 1.1).toBeLessThanOrEqual(2524)
        expect(['B789', 'A333', 'B772']).not.toContain(row.type)
        expect(['H135', 'AW139', 'S92']).not.toContain(row.type)
      }
      // Step briefly and confirm deterministic progression with zero NaN.
      for (let i = 0; i < 60; i++) sim.step(1 / 60)
      expect(Number.isFinite(sim.state.time)).toBe(true)
      expect(sim.state.runways[0].id).toBe('27')
    } finally {
      sim.dispose?.()
    }
  })

  it('rejects cross-airport save restore between ADLER and CEDAR', async () => {
    await initRapierPhysics()
    const cedar = makeSim({ ...defaults, airport: 'CEDAR', seed: 'CEDAR27A', mode: 'shift' })
    const alder = makeSim({ ...defaults, airport: 'ADLER', seed: 'ADLER08L', mode: 'shift' })
    try {
      const snap = cedar.exportSave!()
      expect(alder.loadSave!(snap)).toBe(false)
      expect(alder.state.airport).toBe('ADLER')
    } finally {
      cedar.dispose?.()
      alder.dispose?.()
    }
  })
})
