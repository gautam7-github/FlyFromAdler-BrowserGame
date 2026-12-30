import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createSimulation, DEFAULT_AIRPORT_ID, hasAirport, initRapierPhysics, type Simulation, type Options } from './model'
import { TUTORIAL_OPTIONS } from './model/ops/tutorial'
import {
  CustomiseAirports,
  Dialog,
  Settings,
  Launch,
  History,
  WeatherPanel,
  type ActiveModal,
  type Panel,
} from './view/components/Chrome'
import {
  save,
  restore,
  prefDefaults,
  resolveShiftThemeOverride,
  applyShiftThemePref,
  loadSavedShift,
  clearSavedShift,
  clearSavedShiftSecure,
  validOptions,
  type Preferences,
  type HistoryEntry,
  type SavedShiftRecord,
} from './controller/core'
import { Game } from './view/components/Game'
import { Debrief } from './view/components/Debrief'
import { unlock, silence } from './controller/audio/audio'
import './view/styles/base.css'
import './view/styles/play.css'
import { BudgetPanel } from './view/components/BudgetPanel'
import { AirportProfileDialog } from './view/ui/AirportProfileDialog'
import { modified } from './controller/airport/airport'
import { buildCompactReportSummary } from './model/report/summarize'
import './view/styles/platform.css'
import './view/styles/gx-launch.css'
import './view/styles/workstation.css'
import './view/styles/aerolight-menus.css'
import './view/styles/alder-v3.css'
import './view/styles/design-system.css'
import './view/styles/airport-profile.css'

function BootSkeleton() {
  return (
    <div className="boot-skeleton" role="status" aria-label="Loading Fly From ADLER">
      <div className="boot-skeleton-bar" aria-hidden="true" />
      <div className="boot-skeleton-body" aria-hidden="true">
        <div className="boot-skeleton-rail" />
      </div>
    </div>
  )
}

class Boundary extends React.Component<
  { children: React.ReactNode; recover: () => void; reset: () => void; canRestore: boolean },
  { error: boolean }
> {
  state = { error: false }
  componentDidCatch() {
    if (this.props.canRestore) {
      this.props.recover()
      this.setState({ error: false })
    }
  }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <Dialog title="Shift interrupted">
        <p>The display encountered an error.</p>
        <div className="cta-row">
          {this.props.canRestore && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                this.props.recover()
                this.setState({ error: false })
              }}
            >
              Restore snapshot
            </button>
          )}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              this.props.reset()
              this.setState({ error: false })
            }}
          >
            New shift
          </button>
        </div>
      </Dialog>
    ) : (
      this.props.children
    )
  }
}

function App() {
  const [prefs, set] = useState<Preferences>(() => ({ ...prefDefaults, ...restore('prefs', {}) }))
  const [shiftThemeOverride, setShiftThemeOverride] = useState<'Night' | null>(null)
  const [modal, setModal] = useState<ActiveModal>(null)
  const [sim, load] = useState<Simulation | null>(null)
  const [msg, message] = useState('')
  const [serial, next] = useState(0)
  const [airportVersion, setAirportVersion] = useState(0)
  const [selectedAirport, setSelectedAirport] = useState<string>(() => {
    const last = restore<Partial<Options>>('last', {})
    return last.airport && hasAirport(last.airport) ? last.airport.toUpperCase() : DEFAULT_AIRPORT_ID
  })
  const timer = useRef(0)
  const recorded = useRef<Simulation | null>(null)
  const effectivePrefs = sim && shiftThemeOverride ? { ...prefs, theme: shiftThemeOverride } : prefs

  const open = (p: Panel) => {
    if (p === 'customise') setModal({ kind: 'airport', tab: 'byoa' })
    else setModal(p ? { kind: p } : null)
  }
  const close = () => setModal(null)

  function notify(s: string) {
    clearTimeout(timer.current)
    message(s)
    timer.current = window.setTimeout(() => message(''), 3400)
  }

  function setPrefs(p: Preferences) {
    const resolved = applyShiftThemePref(p, prefs, sim ? shiftThemeOverride : null)
    if (!resolved.prefs.muted) unlock()
    if (resolved.prefs.muted || !resolved.prefs.voice) silence()
    if (resolved.override !== shiftThemeOverride) setShiftThemeOverride(resolved.override)
    set(resolved.prefs)
    save('prefs', resolved.prefs)
  }

  function start(o: Options) {
    silence()
    if (!prefs.muted) unlock()
    if (modified(o.airport) && o.mode !== 'sandbox') {
      notify('Use Sandbox for a custom layout, or reset it in BYOA.')
      return
    }
    const scene = createSimulation(o)
    save('last', o)
    setShiftThemeOverride(resolveShiftThemeOverride(o))
    recorded.current = null
    sim?.dispose?.()
    load(scene)
    next(n => n + 1)
    setModal(null)
    message('')
  }

  function resumeSaved(record?: SavedShiftRecord | null) {
    const target = record ?? loadSavedShift()
    if (!target) {
      notify('No saved shift found.')
      return
    }
    if (!validOptions(target.payload.options)) {
      notify('Saved shift options are invalid or unsupported.')
      return
    }
    silence()
    if (!prefs.muted) unlock()
    const scene = createSimulation(target.payload.options)
    if (!scene.loadSave?.(target.payload)) {
      scene.dispose?.()
      clearSavedShift()
      void clearSavedShiftSecure()
      notify('Saved shift is incompatible with the current airport layout. Start a new shift.')
      return
    }
    setShiftThemeOverride(resolveShiftThemeOverride(target.payload.options))
    recorded.current = null
    sim?.dispose?.()
    load(scene)
    next(n => n + 1)
    setModal(null)
    notify('Resumed saved shift ' + target.meta.seed)
  }

  function end() {
    if (!sim) return
    const s = sim.state
    const st = s.stats
    if (recorded.current !== sim && !s.recovered && !s.options.tutorial && !modified(s.airport)) {
      const row: HistoryEntry = {
        id: Date.now().toString(),
        options: { ...s.options, seed: s.seed },
        score: st.score,
        safety: st.safety,
        time: s.time,
        movements: st.movements,
        grade: st.grade,
        completed: s.ended && s.duration > 0 && s.time >= s.duration - 0.1,
        ...(buildCompactReportSummary(st.report) ? { reportSummary: buildCompactReportSummary(st.report) } : {}),
      }
      save('history', [row, ...restore<HistoryEntry[]>('history', [])].slice(0, 50))
      recorded.current = sim
    }
    silence()
    setModal({ kind: 'debrief' })
  }

  const reset = () => {
    sim?.dispose?.()
    load(null)
    setShiftThemeOverride(null)
    setModal(null)
    message('')
    silence()
  }

  const restored = useRef<Simulation | null>(null)
  const restoreSnapshot = () => {
    if (!sim || restored.current === sim) return reset()
    restored.current = sim
    try {
      if (sim.recover()) {
        setModal(null)
        next(n => n + 1)
        notify('Recovered latest snapshot. Score excluded from history.')
        return
      }
    } catch {
      /* Keep a clean restart available. */
    }
    reset()
    notify('Shift could not be restored. Start a new shift.')
  }

  useEffect(() => {
    if (modal?.kind === 'error' && sim && restored.current !== sim) restoreSnapshot()
  }, [modal, sim])

  const modalKind = modal?.kind ?? null

  return (
    <div className={'app ' + (prefs.contrast ? 'contrast' : '')}>
      <Boundary
        recover={restoreSnapshot}
        reset={reset}
        canRestore={!!sim && restored.current !== sim && modalKind !== 'debrief'}
      >
        {sim?.state.options.mode === 'sandbox' && <BudgetPanel key={'budget' + serial} />}
        {sim ? (
          <Game
            key={serial}
            {...{ sim, prefs: effectivePrefs, setPrefs, modal, openModal: setModal, open, notify, end }}
            onRestartTutorial={() => start(TUTORIAL_OPTIONS)}
            onExitTutorial={reset}
          />
        ) : (
          <Launch
            {...{ start, resumeSaved, prefs, open, selectedAirport, airportVersion }}
            onSelectAirport={setSelectedAirport}
          />
        )}
        {modalKind === 'settings' && (
          <Dialog title="Settings" close={close} width={580}>
            <Settings
              prefs={effectivePrefs}
              set={setPrefs}
              sim={sim}
              notify={notify}
              initialTab={modal?.kind === 'settings' ? modal.tab : undefined}
              onImportSave={rec => resumeSaved(rec)}
            />
          </Dialog>
        )}
        {modalKind === 'history' && (
          <Dialog title="Shift history" close={close}>
            <History start={start} />
          </Dialog>
        )}
        {(modalKind === 'airport' || modalKind === 'customise') && (
          <AirportProfileDialog
            airportId={sim?.state.airport ?? selectedAirport}
            s={sim?.state}
            initialTab={modalKind === 'customise' ? 'byoa' : modal?.kind === 'airport' ? modal.tab : undefined}
            byoaPanel={
              sim ? undefined : (
                <CustomiseAirports
                  activeAirport={selectedAirport}
                  onSelect={id => {
                    setSelectedAirport(id)
                    setModal({ kind: 'airport', tab: 'airport' })
                  }}
                  onRegistryChange={nextId => {
                    setAirportVersion(v => v + 1)
                    if (nextId) setSelectedAirport(nextId)
                  }}
                />
              )
            }
            onClose={close}
          />
        )}
        {sim && modalKind === 'weather' && (
          <Dialog title="Weather and ATIS" close={close} width={540}>
            <WeatherPanel
              sim={sim}
              notify={notify}
              onOpenRunways={() => setModal({ kind: 'settings', tab: 'runways' })}
            />
          </Dialog>
        )}
        {sim && modalKind === 'end' && (
          <Dialog title="End shift?" close={close}>
            <p>Close this shift and open the debrief.</p>
            <div className="cta-row">
              <button type="button" className="secondary" onClick={close}>
                Resume
              </button>
              <button type="button" className="primary" onClick={end}>
                End shift
              </button>
            </div>
          </Dialog>
        )}
        {sim && modalKind === 'error' && (
          <Dialog title="Simulation stopped">
            <div className="cta-row">
              {restored.current !== sim && (
                <button type="button" className="primary" onClick={restoreSnapshot}>
                  Restore snapshot
                </button>
              )}
              <button type="button" className="secondary" onClick={end}>
                End shift
              </button>
            </div>
          </Dialog>
        )}
        {sim && modalKind === 'debrief' && (
          <Dialog title="Shift debrief" wide>
            <Debrief sim={sim} done={reset} again={() => start(sim.state.options)} />
          </Dialog>
        )}
        {!modal && msg && (
          <div className="toast" role="status">
            {msg}
          </div>
        )}
      </Boundary>
    </div>
  )
}

const root = createRoot(document.getElementById('root')!)
root.render(<BootSkeleton />)
initRapierPhysics().finally(() => {
  root.render(<App />)
})
