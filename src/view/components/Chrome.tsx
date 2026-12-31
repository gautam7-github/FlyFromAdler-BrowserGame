import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Options, Simulation, Weather } from '../../model/types'
import { createSimulation, getAirport, listAirports } from '../../model'
import { isBuiltinAirport, unregisterAirport } from '../../model/airports/registry'
import { getAirportSummaryCounts } from '../../model/airports/profile'
import { collectTemplateFilesFromEntries, installAirportTemplate, validateAirportTemplateSource } from '../../controller/airport/template'
import { downloadAirportGuide } from '../../controller/airportGuide'
import { evaluateSwapGuard } from '../../controller/runwayGuards'
import { TUTORIAL_OPTIONS } from '../../model/ops/tutorial'
import {
  TRAFFIC_DENSITY_LEVELS,
  defaults,
  buildShiftRecord,
  densityForTraffic,
  trafficForDensity,
  download,
  loadSavedShift,
  loadSavedShiftSecure,
  saveShiftSecure,
  clearSavedShift,
  clearSavedShiftSecure,
  STORAGE_PREFIX,
  prefDefaults,
  modes,
  pad,
  restore,
  seed,
  time,
  wind,
  type HistoryEntry,
  type Preferences,
  type SavedShiftRecord,
} from '../../controller/core'
import {
  MIN_PASSPHRASE_LENGTH,
  exportPassphraseSave,
  importPassphraseSave,
} from '../../controller/secureSave'
import { clearAllBrowserData } from '../../controller/siteInfo'
import { createUrlStateDebouncer, readUrlState, writeUrlState } from '../../controller/urlState'
import { Scope } from '../canvas/Scope'
import { averageWind } from '../../model/flight/weather-instrument'
import { Dialog as SharedDialog, Slider as SharedSlider, TabGroup, Toggle as SharedToggle } from '../ui/primitives'
import { AlderSelect } from '../ui/AlderSelect'
import { AlderRunwayPanel } from '../ui/AlderRunwayPanel'
import { AVIATION_ICONS } from '../ui/aviationIcons'
import { enableBudget, showBudget } from './BudgetPanel'

const icons = {
  tower: 'M12 2v4M5 6h14l2 3-3 5H6L3 9zM4 9h16M9 9l1 5M15 9l-1 5M9 14 8 22h8l-1-8M5 22h14',
  settings: 'M4 6h8m4 0h4M4 12h3m4 0h9M4 18h10m4 0h2M16 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  keyboard: 'M2 5h20v14H2zM5 9h.1M9 9h.1M13 9h.1M17 9h.1M5 12h.1M9 12h.1M13 12h.1M17 12h.1M8 15h8',
  history: 'M3 4v6h6M4 9a9 9 0 1 1 1 9M12 7v5l4 2',
  replay: 'M3 4v6h6M4 9a9 9 0 1 1 1 9',
  close: 'M5 5l14 14M5 19 19 5',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  pause: 'M7 5v14M16 5v14',
  play: 'M6 4v16l14-8z',
  stop: 'M5 5h14v14H5z',
  sound: 'M3 9v6h5l5 4V5L8 9zM16 9q3 3 0 6M19 5q6 7 0 14',
  muted: 'M3 9v6h5l5 4V5L8 9zM16 9l6 6M16 15l6-6',
  screen: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  radar: 'M12 12 20 4M21 12a9 9 0 1 1-6-8.5M17 12a5 5 0 1 1-5-5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  airport: 'M3 14 10 9V4q2-4 4 0v5l7 5v2l-7-2v5l3 2v1l-5-1-5 1v-1l3-2v-5l-7 2z',
  weather: 'M5 18a4 4 0 0 1 0-8 6 6 0 0 1 12-.5A4.5 4.5 0 0 1 18 18z',
  strips: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  radio: 'M3 11v2M7 7v10M12 3v18M17 7v10M21 11v2',
  pin: 'M8 4h8l-1 6 4 5H5l4-5zM12 15v6',
  expand: 'M6 9l6 6 6-6',
  shuffle: 'M3 6h3q4 0 6 6t6 6h3M3 18h3q2 0 4-3M14 9q2-3 4-3h3M18 3l3 3-3 3M18 15l3 3-3 3',
  focus: 'M3 12h4M17 12h4M12 3v4M12 17v4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  wind: 'M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h8a2 2 0 1 1-2 2',
  storm: 'M6 15a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.7-1A3.8 3.8 0 0 1 18 13M13 11l-3 5h3l-2 5',
  fog: 'M4 10h16M3 14h14M6 18h13M7 6h10',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2',
  infinity: 'M8 12c-1.5-2.5-4.5-2.5-4.5 0s3 2.5 4.5 0c1.5-2.5 4.5-2.5 4.5 0s-3 2.5-4.5 0m4.5 0c1.5-2.5 4.5-2.5 4.5 0s-3 2.5-4.5 0',
  shield: 'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  alert: 'M12 3L2 20h20zM12 10v4M12 17h.01',
  wrench: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-3-3z',
  landside: 'M7 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4M3 15v-3l2.2-5h13.6L21 12v3h-2M9 15h6M5 15H3M5.5 11.5h13',
  ...AVIATION_ICONS,
}

export type IconName = keyof typeof icons

export type SettingsTab = 'runways' | 'display' | 'audio' | 'save'

export type Panel = 'settings' | 'history' | 'customise' | 'weather' | 'airport' | 'end' | 'debrief' | 'error' | null

export type ActiveModal =
  | null
  | { kind: 'settings'; tab?: SettingsTab }
  | { kind: 'history' }
  | { kind: 'customise' }
  | { kind: 'weather' }
  | { kind: 'end' }
  | { kind: 'reload' }
  | { kind: 'debrief' }
  | { kind: 'error' }
  | { kind: 'find' }
  | { kind: 'legend' }
  | { kind: 'runways' }
  | { kind: 'airport'; tab?: 'airport' | 'byoa' | 'shift' }
  | { kind: 'entity' }

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'pause' ? 4 : 1.75}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  )
}

export function IButton({
  icon,
  label,
  onClick,
  active = false,
  show = false,
  disabled = false,
}: {
  icon: IconName
  label: string
  onClick: () => void
  active?: boolean
  show?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={'tool ' + (active ? 'active' : '')}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} />
      {show && <span>{label}</span>}
    </button>
  )
}

export function Dialog({
  children,
  title,
  close,
  wide = false,
  width,
}: {
  children: ReactNode
  title: string
  close?: () => void
  wide?: boolean
  width?: number
}) {
  return (
    <SharedDialog title={title} onClose={close} wide={wide} width={width}>
      {children}
    </SharedDialog>
  )
}

export function Segment<T extends string | number>({
  value,
  choices,
  onChange,
  label,
}: {
  value: T
  choices: [T, string][]
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="mac-tab-track mac-tab-track-fill" role="group" aria-label={label}>
      {choices.map(([k, t]) => (
        <button
          key={String(k)}
          type="button"
          className={'mac-tab-btn' + (value === k ? ' active' : '')}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
        >
          {t}
        </button>
      ))}
    </div>
  )
}

function RadioGroup<T extends string>({
  values,
  value,
  set,
  label,
}: {
  values: Record<T, string>
  value: T
  set: (t: T) => void
  label: string
}) {
  return (
    <div className="field">
      <span>{label}</span>
      <Segment label={label} choices={Object.entries(values) as [T, string][]} value={value} onChange={set} />
    </div>
  )
}

export function Toggle({
  label,
  checked,
  set,
}: {
  label: string
  checked: boolean
  set: (v: boolean) => void
}) {
  return <SharedToggle label={label} checked={checked} onChange={set} />
}

export function runwayEnds(r: { id: string; reciprocal: string; start: { x: number }; end: { x: number }; heading: number }) {
  const isWestbound = r.end.x < r.start.x || (r.end.x === r.start.x && Math.sin(r.heading) < 0)
  return {
    westId: isWestbound ? r.id : r.reciprocal,
    eastId: isWestbound ? r.reciprocal : r.id,
  }
}

export function Settings({
  prefs,
  set,
  sim,
  notify,
  onImportSave,
  initialTab,
}: {
  prefs: Preferences
  set: (v: Preferences) => void
  sim?: Simulation | null
  notify?: (msg: string) => void
  onImportSave?: (record: SavedShiftRecord) => void
  initialTab?: SettingsTab
}) {
  const update = (x: Partial<Preferences>) => set({ ...prefs, ...x })
  const [passphrase, setPassphrase] = useState('')
  const [saveMsg, setSaveMsg] = useState('')
  const [saveErr, setSaveErr] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [tab, setTab] = useState<SettingsTab>(() =>
    initialTab ?? (sim?.state ? 'runways' : 'display'),
  )
  useEffect(() => {
    if (initialTab) setTab(initialTab)
  }, [initialTab])
  const s = sim?.state
  const activeTab = !sim || !s ? (tab === 'runways' ? 'display' : tab) : tab

  async function handleQuickSave() {
    if (!sim) return
    setBusy(true)
    setSaveMsg('')
    setSaveErr(false)
    try {
      const { record, encrypted, error } = await saveShiftSecure(sim, 'manual')
      if (!record) {
        const errMsg = error ?? 'Could not save shift.'
        setSaveErr(true)
        setSaveMsg(errMsg)
        notify?.(errMsg)
        return
      }
      const msg = encrypted
        ? 'Shift saved locally (AES-GCM encrypted).'
        : 'Shift saved locally.'
      setSaveMsg(msg)
      notify?.(msg)
    } catch (e) {
      setSaveErr(true)
      setSaveMsg(e instanceof Error ? e.message : 'Could not save shift.')
    } finally {
      setBusy(false)
    }
  }

  async function handleExportEncrypted() {
    if (!sim) return
    setBusy(true)
    setSaveMsg('')
    setSaveErr(false)
    try {
      const record = buildShiftRecord(sim, 'manual')
      if (!record) throw new Error('Shift export unavailable.')
      const encrypted = await exportPassphraseSave(record, passphrase)
      download(`${sim.state.seed}.alder-save.json`, encrypted, 'application/json')
      setSaveMsg('Exported encrypted save file (PBKDF2 + AES-256-GCM).')
      notify?.('Encrypted save exported.')
    } catch (e) {
      setSaveErr(true)
      setSaveMsg(e instanceof Error ? e.message : 'Could not export encrypted save.')
    } finally {
      setBusy(false)
    }
  }

  async function handleImportEncrypted(file?: File) {
    if (!file) return
    setBusy(true)
    setSaveMsg('')
    setSaveErr(false)
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Encrypted save file is too large.')
      const record = await importPassphraseSave(await file.text(), passphrase)
      setPassphrase('')
      setSaveMsg('Encrypted save verified and loaded.')
      onImportSave?.(record)
    } catch (e) {
      setSaveErr(true)
      setSaveMsg(e instanceof Error ? e.message : 'Could not unlock encrypted save.')
    } finally {
      setBusy(false)
    }
  }

  async function handleClearSavedShift() {
    setBusy(true)
    setSaveMsg('')
    setSaveErr(false)
    try {
      clearSavedShift()
      await clearSavedShiftSecure()
      const msg = 'Saved shift deleted.'
      setSaveMsg(msg)
      notify?.(msg)
    } catch (e) {
      setSaveErr(true)
      setSaveMsg(e instanceof Error ? e.message : 'Could not delete saved shift.')
    } finally {
      setBusy(false)
    }
  }

  function handleClearHistory() {
    setSaveMsg('')
    setSaveErr(false)
    try {
      localStorage.removeItem(STORAGE_PREFIX + 'history')
      const msg = 'Shift history cleared.'
      setSaveMsg(msg)
      notify?.(msg)
      if (typeof window !== 'undefined') window.location.reload()
    } catch {
      setSaveErr(true)
      setSaveMsg('Could not clear shift history.')
    }
  }

  async function handleDeleteAllData() {
    setBusy(true)
    setSaveMsg('')
    setSaveErr(false)
    try {
      const res = await clearAllBrowserData()
      setConfirmWipe(false)
      if (!res.ok || !res.idbCleared) {
        const msg = `Partial delete: removed ${res.removed} key(s); ${res.idbCleared ? 'IndexedDB cleared' : 'IndexedDB blocked or unavailable'}.`
        setSaveErr(true)
        setSaveMsg(msg)
        notify?.(msg)
        return
      }
      set(prefDefaults)
      const msg = `Deleted all stored data (${res.removed} key(s) and encrypted saves).`
      setSaveMsg(msg)
      notify?.(msg)
    } catch (e) {
      setSaveErr(true)
      setSaveMsg(e instanceof Error ? e.message : 'Could not delete all stored data.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="v3-settings">
      <div className="v3-settings-tabs-row">
        <TabGroup
          label="Settings sections"
          value={activeTab}
          onChange={setTab}
          tabs={[
            ...(sim && s
              ? [{ id: 'runways' as const, label: 'Runways', tabId: 'settings-tab-runways', controls: 'settings-panel-runways' }]
              : []),
            { id: 'display' as const, label: 'Display', tabId: 'settings-tab-display', controls: 'settings-panel-display' },
            { id: 'audio' as const, label: 'Audio', tabId: 'settings-tab-audio', controls: 'settings-panel-audio' },
            { id: 'save' as const, label: 'Save', tabId: 'settings-tab-save', controls: 'settings-panel-save' },
          ]}
        />
      </div>

      <div className="mac-tab-panels">
      {sim && s && (
        <div
          id="settings-panel-runways"
          role="tabpanel"
          aria-labelledby="settings-tab-runways"
          className="mac-tab-panel v3-settings-panel"
          hidden={activeTab !== 'runways'}
        >
          <AlderRunwayPanel sim={sim} prefs={prefs} setPrefs={set} notify={notify} />
        </div>
      )}

      {(
        <div
          id="settings-panel-display"
          role="tabpanel"
          aria-labelledby="settings-tab-display"
          className="mac-tab-panel v3-settings-panel"
          hidden={activeTab !== 'display'}
        >
          <div className="field">
            <span>Workspace view</span>
            <Segment<'guided' | 'expert'>
              value={prefs.layoutMode ?? 'guided'}
              choices={[
                ['guided', 'Guided'],
                ['expert', 'Expert'],
              ]}
              onChange={layoutMode => update({ layoutMode })}
              label="Workspace view"
            />
          </div>
          <RadioGroup
            values={{ Auto: 'Auto', Day: 'Day', Obsidian: 'Obsidian', Dusk: 'Dusk', Night: 'Night' }}
            value={prefs.theme}
            set={theme => update({ theme })}
            label="Theme"
          />
          <div className="field">
            <span>Roof view</span>
            <Segment<'exterior' | 'cutaway'>
              value={prefs.roofView ?? 'exterior'}
              choices={[
                ['exterior', 'Exterior'],
                ['cutaway', 'Cutaway'],
              ]}
              onChange={roofView => update({ roofView })}
              label="Roof view"
            />
          </div>
          <div className="field">
            <span>Projected track</span>
            <Segment<number>
              value={prefs.vector}
              choices={[
                [0, 'Off'],
                [30, '30 s'],
                [60, '60 s'],
              ]}
              onChange={vector => update({ vector })}
              label="Projected track"
            />
          </div>
          <div className="v3-settings-list">
            <Toggle label="Show taxiway labels" checked={prefs.taxi} set={taxi => update({ taxi })} />
            <Toggle
              label="Show landside traffic"
              checked={prefs.landside !== false}
              set={landside => update({ landside })}
            />
            <Toggle
              label="High contrast (colour-blind friendly)"
              checked={prefs.contrast}
              set={contrast => update({ contrast })}
            />
            <Toggle
              label="Show quick guide on next shift"
              checked={prefs.tutorial}
              set={tutorial => update({ tutorial })}
            />
          </div>
        </div>
      )}

      {(
        <div
          id="settings-panel-audio"
          role="tabpanel"
          aria-labelledby="settings-tab-audio"
          className="mac-tab-panel v3-settings-panel"
          hidden={activeTab !== 'audio'}
        >
          <div className="v3-settings-list">
            <Toggle label="Radio and warning audio" checked={!prefs.muted} set={x => update({ muted: !x })} />
            {typeof window !== 'undefined' && 'speechSynthesis' in window && (
              <Toggle
                label="Voice synthesis"
                checked={prefs.voice}
                set={voice => update({ voice, muted: voice ? false : prefs.muted })}
              />
            )}
          </div>
          <small className="v3-settings-note">
            Enabling voice synthesis unmutes radio audio automatically and uses your browser&apos;s installed voices.
          </small>
        </div>
      )}

      {(
        <div
          id="settings-panel-save"
          role="tabpanel"
          aria-labelledby="settings-tab-save"
          className="mac-tab-panel v3-settings-panel"
          hidden={activeTab !== 'save'}
        >
          {sim && (
            <div className="v3-save-actions">
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() => void handleQuickSave()}
              >
                Save shift now
              </button>
            </div>
          )}
          <div className="field">
            <label htmlFor="save-passphrase">
              Passphrase ({passphrase.length}/{MIN_PASSPHRASE_LENGTH} min characters, never stored)
            </label>
            <input
              id="save-passphrase"
              type="password"
              className="v3-save-passphrase"
              autoComplete="new-password"
              value={passphrase}
              onChange={e => setPassphrase(e.target.value)}
              placeholder="Enter passphrase to lock or unlock file"
            />
          </div>
          <div className="v3-save-actions">
            {sim && (
              <button
                type="button"
                className="secondary"
                disabled={busy || passphrase.length < MIN_PASSPHRASE_LENGTH}
                onClick={() => void handleExportEncrypted()}
              >
                Export encrypted save
              </button>
            )}
            <label className="secondary v3-save-import-lbl">
              Import encrypted save
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy || !passphrase}
                onChange={e => {
                  void handleImportEncrypted(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          </div>
          {saveMsg && (
            <small
              className={`v3-rwy-feedback ${saveErr ? 'is-err' : 'is-ok'}`}
              role={saveErr ? 'alert' : 'status'}
            >
              {saveMsg}
            </small>
          )}
          <div className="v3-save-danger-zone" role="region" aria-label="Stored browser data">
            <span className="v3-save-danger-title">Stored data</span>
            <p className="v3-save-danger-note">
              Delete your saved shift, shift history, or every local key and encrypted IndexedDB save in this browser.
            </p>
            <div className="v3-save-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => void handleClearSavedShift()}
              >
                Clear saved shift
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={handleClearHistory}
              >
                Clear shift history
              </button>
              {!confirmWipe ? (
                <button
                  type="button"
                  className="secondary v3-btn-danger-outline"
                  disabled={busy}
                  onClick={() => setConfirmWipe(true)}
                >
                  Delete all stored data
                </button>
              ) : (
                <span className="v3-wipe-confirm" role="group" aria-label="Confirm delete all stored data">
                  <button
                    type="button"
                    className="secondary v3-btn-danger-solid"
                    disabled={busy}
                    onClick={() => void handleDeleteAllData()}
                  >
                    Confirm delete all
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => setConfirmWipe(false)}
                  >
                    Cancel
                  </button>
                </span>
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  )
}

const HISTORY_PAGE = 10

export function History({ start }: { start: (o: Options) => void }) {
  const [cleared, setCleared] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const h = cleared ? [] : restore<HistoryEntry[]>('history', [])
  const [limit, setLimit] = useState(HISTORY_PAGE)
  if (!h.length) return <p>{cleared ? 'Shift history cleared.' : 'No completed shifts yet.'}</p>
  const visible = h.slice(0, limit)
  const remaining = Math.max(0, h.length - visible.length)
  return (
    <>
      <div className="v3-history-head">
        <p>
          Personal best: <b>{Math.max(0, ...h.filter(r => r.completed).map(r => r.score))}</b>
        </p>
        {!confirmClear ? (
          <button type="button" className="secondary" onClick={() => setConfirmClear(true)}>
            Clear history
          </button>
        ) : (
          <span className="v3-wipe-confirm" role="group" aria-label="Confirm clear shift history">
            <button
              type="button"
              className="secondary v3-btn-danger-solid"
              onClick={() => {
                try {
                  localStorage.removeItem(STORAGE_PREFIX + 'history')
                  if (typeof window !== 'undefined') window.location.reload()
                } catch {
                  /* ignore */
                }
                setCleared(true)
                setConfirmClear(false)
              }}
            >
              Confirm clear
            </button>
            <button type="button" className="secondary" onClick={() => setConfirmClear(false)}>
              Cancel
            </button>
          </span>
        )}
      </div>
      {visible.map(r => (
        <button type="button" className="record" key={r.id} onClick={() => start(r.options)}>
          <span>
            <strong>
              {r.options.airport} {modes[r.options.mode]}
            </strong>
            <small>
              {r.options.seed} {time(r.time)} {r.movements} movements
            </small>
          </span>
          <span>
            {r.score} pts {r.completed ? r.grade : 'Ended early'}
            <small>Replay seed</small>
          </span>
        </button>
      ))}
      {remaining > 0 && (
        <button
          type="button"
          className="secondary v3-show-more"
          onClick={() => setLimit(n => n + HISTORY_PAGE)}
        >
          Show more ({remaining} remaining)
        </button>
      )}
    </>
  )
}

const SURFACE_OPTIONS = [
  { value: 'DRY', label: 'Dry' },
  { value: 'DAMP', label: 'Damp' },
  { value: 'WET', label: 'Wet' },
  { value: 'CONTAMINATED', label: 'Standing water' },
] as const

export function Sliders({
  weather,
  set,
}: {
  weather: Weather
  set: (v: Partial<Weather>) => void
}) {
  function slider(
    label: string,
    v: number,
    min: number,
    max: number,
    step: number,
    suffix: string,
    update: (v: number) => void,
  ) {
    return (
      <div className="slider">
        <span>{label}</span>
        <SharedSlider
          min={min}
          max={max}
          step={step}
          value={v}
          ariaLabel={label}
          onChange={({ value }) => update(value)}
        />
        <b>
          {Math.round(v)}
          {suffix}
        </b>
      </div>
    )
  }

  return (
    <div className="sliders">
      {slider('Direction', weather.windDir, 0, 359, 1, '°', windDir => set({ windDir }))}
      {slider('Wind', weather.windSpeed, 0, 40, 1, ' kt', windSpeed => set({ windSpeed, gust: windSpeed }))}
      {slider('Visibility', weather.visibility, 100, 16000, 100, ' m', visibility => set({ visibility }))}
      {slider('Ceiling', weather.ceiling, 100, 8000, 100, ' ft', ceiling => set({ ceiling }))}
      {slider('Temperature', weather.temperature, -5, 40, 1, '°C', temperature => set({ temperature }))}
      <div className="field surface">
        <span>Runway surface</span>
        <AlderSelect<Weather['surface']>
          ariaLabel="Runway surface"
          value={weather.surface}
          options={SURFACE_OPTIONS}
          onChange={surface => set({ surface })}
        />
      </div>
    </div>
  )
}

export const atisWord = (code: string) =>
  'Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(
    ' ',
  )[code.charCodeAt(0) - 65]?.toUpperCase() ?? code

export function WindRose({ dir }: { dir: number }) {
  return (
    <svg className="windrose" width={42} height={42} viewBox="0 0 42 42" fill="none" aria-hidden="true">
      <circle cx="21" cy="21" r="18" stroke="currentColor" />
      {Array.from({ length: 16 }, (_, i) => (
        <path key={i} d={'M21 3v' + (i % 4 ? 2 : 4)} transform={'rotate(' + i * 22.5 + ' 21 21)'} stroke="currentColor" />
      ))}
      <path d="M21 8 26 26 21 23 16 26Z" fill="var(--accent)" transform={'rotate(' + dir + ' 21 21)'} />
    </svg>
  )
}

export function WeatherPanel({
  sim,
  notify,
  onOpenRunways,
}: {
  sim: Simulation
  notify: (s: string) => void
  onOpenRunways?: () => void
}) {
  const s = sim.state
  const w = s.weather
  const average = averageWind(s.windObservations, s.time)
  const [, redraw] = useState(0)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  function apply(patch: Partial<Weather>) {
    const r = sim.configureWeather(patch)
    redraw(n => n + 1)
    if (!r.ok) {
      setFeedback({ ok: false, text: r.message })
      notify(r.message)
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => redraw(n => n + 1), 500)
    return () => clearInterval(timer)
  }, [sim])

  const avg = average
    ? average.direction === null
      ? 'Calm'
      : pad(Math.round(average.direction) % 360 || 360, 3) + '° ' + Math.round(average.speed) + ' kt'
    : 'Awaiting samples'

  return (
    <>
      <div className="wx-head">
        <WindRose dir={w.windDir} />
        <div>
          <strong>
            {wind(w)} {w.temperature.toFixed(0)}°C {w.surface}
          </strong>
          <small>
            {w.lvp ? 'Low visibility procedures' : w.vmc ? 'Visual conditions' : 'Instrument conditions'}{' '}
            {Math.round(w.visibility)} m visibility {Math.round(w.ceiling)} ft ceiling
          </small>
        </div>
      </div>
      <p className="raw">{w.metar}</p>
      <h3>ATIS {atisWord(w.atis)}</h3>
      <p>
        {s.config} QNH {Math.round(w.pressure)} hPa
      </p>
      <div className="rwy-card">
        <b>Wind reading</b>
        <span>Current {Math.round(w.windSpeed)} kt</span>
        <span>Gust {w.gust > w.windSpeed ? Math.round(w.gust) + ' kt' : 'None'}</span>
        <span>
          2-minute average {avg}
          {average && average.seconds < 120 ? ' (' + average.seconds + ' s)' : ''}
        </span>
      </div>
      <h3>Active runways</h3>
      {s.runways
        .filter(r => r.active !== 'CLOSED')
        .map(r => (
          <div key={r.id} className="rwy-card">
            <b>
              {r.id} {r.active}
            </b>
            <span>
              {r.headwind >= 0 ? 'Headwind' : 'Tailwind'} {Math.round(Math.abs(r.headwind))} KT
            </span>
            <span>Crosswind {Math.round(Math.abs(r.crosswind))} KT</span>
            {r.status !== 'FREE' && <span>{r.status}</span>}
          </div>
        ))}
      <div className="v3-rwy-actions">
        <button
          type="button"
          className="secondary v3-rwy-action-btn"
          title={evaluateSwapGuard(s).allowed ? 'Clear the runway and land or divert traffic inside 6 NM before swapping direction.' : evaluateSwapGuard(s).reason}
          onClick={() => {
            const result = sim.changeConfiguration()
            setFeedback({ ok: result.ok, text: result.message })
            redraw(n => n + 1)
            notify(result.message)
          }}
        >
          Swap runway configuration
        </button>
        {onOpenRunways && (
          <button
            type="button"
            className="primary v3-rwy-action-btn"
            onClick={onOpenRunways}
          >
            Manage runways &amp; lights
          </button>
        )}
      </div>
      {feedback && (
        <p
          className={`v3-rwy-feedback ${feedback.ok ? 'is-ok' : 'is-err'}`}
          role={feedback.ok ? 'status' : 'alert'}
        >
          {feedback.text}
        </p>
      )}
      {w.lvp && (
        <p>
          RVR touchdown, midpoint, rollout: <b>{w.rvr.map(v => Math.round(v)).join(' / ')} m</b>
        </p>
      )}
      {s.options.mode === 'sandbox' && (
        <>
          <h3>Sandbox conditions</h3>
          <Sliders weather={w} set={apply} />
        </>
      )}
    </>
  )
}

function loadInitialOptions(): Options {
  const saved = restore<Partial<Options>>('last', {})
  const url = typeof location !== 'undefined' ? readUrlState(location.search) : {}
  const base: Options = { ...defaults, ...saved, seed: seed() }
  return {
    ...base,
    ...(url.mode !== undefined ? { mode: url.mode } : {}),
    ...(url.dur !== undefined ? { duration: url.dur } : {}),
    ...(url.diff !== undefined ? { difficulty: url.diff } : {}),
    ...(url.wx !== undefined ? { preset: url.wx } : {}),
    ...(url.seed !== undefined ? { seed: url.seed } : {}),
    ...(url.night !== undefined ? { night: url.night } : {}),
    ...(url.emg !== undefined ? { emergencies: url.emg } : {}),
    ...(url.maint !== undefined ? { maintenance: url.maint } : {}),
    ...(url.traffic !== undefined ? { traffic: url.traffic, trafficDensity: densityForTraffic(url.traffic) } : {}),
  }
}

interface DropEntryLike {
  isFile: boolean
  isDirectory: boolean
  name: string
  fullPath?: string
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void
  createReader?: () => {
    readEntries: (cb: (entries: DropEntryLike[]) => void, err?: (e: unknown) => void) => void
  }
}

async function readAllDirectoryEntries(entry: DropEntryLike): Promise<DropEntryLike[]> {
  const reader = entry.createReader?.()
  if (!reader) return []
  const collected: DropEntryLike[] = []
  while (true) {
    const batch = await new Promise<DropEntryLike[]>((resolve, reject) => {
      reader.readEntries(resolve, reject)
    })
    if (!batch.length) break
    collected.push(...batch)
  }
  return collected
}

async function collectDroppedEntries(entry: DropEntryLike, prefix = ''): Promise<{ path: string; text: string }[]> {
  const nextPath = prefix ? `${prefix}/${entry.name}` : entry.name
  if (entry.isFile && entry.file) {
    if (!entry.name.toLowerCase().endsWith('.json')) return []
    const file = await new Promise<File>((resolve, reject) => {
      entry.file!(resolve, reject)
    })
    return [{ path: (entry.fullPath || nextPath).replace(/^\/+/, ''), text: await file.text() }]
  }
  if (entry.isDirectory && entry.createReader) {
    const children = await readAllDirectoryEntries(entry)
    const nested = await Promise.all(children.map(child => collectDroppedEntries(child, nextPath)))
    return nested.flat()
  }
  return []
}

async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer,
): Promise<{ path: string; text: string }[]> {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : []
  const withEntry = items
    .map(item => ((item as DataTransferItem & { webkitGetAsEntry?: () => unknown }).webkitGetAsEntry?.() as DropEntryLike | null) ?? null)
    .filter((entry): entry is DropEntryLike => entry !== null)
  if (withEntry.length > 0) {
    const nested = await Promise.all(withEntry.map(entry => collectDroppedEntries(entry)))
    return nested.flat()
  }
  return Promise.all(
    Array.from(dataTransfer.files)
      .filter(file => file.name.toLowerCase().endsWith('.json'))
      .map(async file => ({
        path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
        text: await file.text(),
      })),
  )
}

export function CustomiseAirports({
  activeAirport,
  onSelect,
  onRegistryChange,
}: {
  activeAirport: string
  onSelect: (id: string) => void
  onRegistryChange: (nextAirportId?: string) => void
}) {
  const [version, setVersion] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const dragDepthRef = useRef(0)
  const installed = useMemo(() => listAirports(), [version])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.setAttribute('webkitdirectory', '')
    el.setAttribute('directory', '')
  }, [])

  const installEntries = async (entries: { path: string; text: string }[]) => {
    const files = collectTemplateFilesFromEntries(entries)
    if (!Object.keys(files).length) {
      setStatus({ ok: false, text: 'No JSON files found in folder.' })
      return
    }
    const check = validateAirportTemplateSource(files)
    if (check.errors.length > 0) {
      setStatus({ ok: false, text: check.errors[0] })
      return
    }
    if (check.module?.meta.id && isBuiltinAirport(check.module.meta.id)) {
      setStatus({
        ok: false,
        text: `Cannot overwrite built-in ${check.module.meta.id} airport. Use a distinct 3–8 character code.`,
      })
      return
    }
    const mod = installAirportTemplate(files, { replace: true })
    setVersion(v => v + 1)
    onRegistryChange(mod.meta.id)
    setStatus({ ok: true, text: `Loaded ${mod.meta.id} (${mod.meta.name})` })
  }

  const importFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    try {
      const entries = await Promise.all(
        Array.from(fileList)
          .filter(file => file.name.toLowerCase().endsWith('.json'))
          .map(async file => ({
            path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
            text: await file.text(),
          })),
      )
      await installEntries(entries)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setStatus({ ok: false, text: message.split('\n')[0] || 'Invalid airport pack.' })
    } finally {
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const importDrop = async (dataTransfer: DataTransfer) => {
    try {
      const entries = await extractFilesFromDataTransfer(dataTransfer)
      await installEntries(entries)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setStatus({ ok: false, text: message.split('\n')[0] || 'Invalid airport pack.' })
    }
  }

  const removeAirport = (id: string) => {
    unregisterAirport(id)
    setVersion(v => v + 1)
    onRegistryChange(activeAirport === id ? 'ADLER' : undefined)
    setStatus({ ok: true, text: `Removed ${id}` })
  }

  return (
    <div
      className="customise-panel"
      onDragEnter={e => {
        if (!e.dataTransfer?.types?.includes('Files')) return
        e.preventDefault()
        dragDepthRef.current += 1
        setDragging(true)
      }}
      onDragOver={e => {
        if (e.dataTransfer?.types?.includes('Files')) e.preventDefault()
      }}
      onDragLeave={() => {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
        if (dragDepthRef.current === 0) setDragging(false)
      }}
      onDrop={e => {
        dragDepthRef.current = 0
        setDragging(false)
        if (!e.dataTransfer?.files?.length && !e.dataTransfer?.items?.length) return
        e.preventDefault()
        void importDrop(e.dataTransfer)
      }}
    >
      <section className="customise-intro" aria-label="About BYOA">
        <strong>Bring your own airport</strong>
        <p>Load, validate, and switch between custom airport pack folders in Sandbox, or fly ADLER and CEDAR.</p>
      </section>

      <section className="customise-section">
        <h3>Airports</h3>
        <div className="customise-list">
          {installed.map(a => {
            const isActive = a.meta.id === activeAirport
            const counts = getAirportSummaryCounts(a)
            const standLabel =
              counts.totalStandSlots > counts.activeStands
                ? `${counts.activeStands} active stands (${counts.totalStandSlots} slots incl. MARS)`
                : `${counts.activeStands} stands`
            return (
              <div key={a.meta.id} className="customise-row">
                <div className="customise-meta">
                  <strong>{a.meta.id}</strong>
                  <span className="customise-name">{a.meta.name}</span>
                  <span className="customise-stats">
                    {counts.runwayStrips} runways ({counts.runwayEnds} ends) · {standLabel}
                  </span>
                </div>
                <div className="customise-actions">
                  {isActive ? (
                    <span className="customise-active">Active</span>
                  ) : (
                    <button type="button" className="secondary" onClick={() => onSelect(a.meta.id)}>
                      Use
                    </button>
                  )}
                  {!isBuiltinAirport(a.meta.id) && (
                    <button type="button" className="secondary" onClick={() => removeAirport(a.meta.id)}>
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <section className="customise-section customise-import">
        <h3>Add airport pack</h3>
        <div className={`customise-import-row${dragging ? ' is-dragging' : ''}`}>
          <div className="customise-import-copy">
            <span>{dragging ? 'Drop folder to import airport pack' : 'Select or drop a pack folder'}</span>
            <span className="customise-hint">airport.json, airfield/runways.json, airfield/graph.json</span>
          </div>
          <div className="customise-actions">
            <button type="button" className="primary" onClick={() => inputRef.current?.click()}>
              Load folder
            </button>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".json,application/json"
            hidden
            aria-label="Import airport pack folder"
            onChange={e => void importFiles(e.target.files)}
          />
        </div>
        {status && (
          <p
            role={status.ok ? 'status' : 'alert'}
            className={status.ok ? 'customise-status-ok' : 'customise-status-err'}
          >
            {status.text}
          </p>
        )}
      </section>

      <section className="customise-section customise-import">
        <h3>Build your own airport</h3>
        <div className="customise-import-row">
          <div className="customise-import-copy">
            <span>Pack schema, validator command, and setup guide</span>
            <span className="customise-hint">Open the reference page or save the Markdown guide.</span>
          </div>
          <div className="customise-actions">
            <a className="secondary customise-link-btn" href="./build-airport.html">
              View guide
            </a>
            <button type="button" className="secondary" onClick={downloadAirportGuide}>
              Download guide (.md)
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

export function Launch({
  start,
  resumeSaved,
  prefs,
  open,
  selectedAirport,
  onSelectAirport,
  airportVersion = 0,
}: {
  start: (o: Options) => void
  resumeSaved?: (record: SavedShiftRecord) => void
  prefs: Preferences
  open: (p: Panel) => void
  selectedAirport?: string
  onSelectAirport?: (id: string) => void
  airportVersion?: number
}) {
  const availableAirports = useMemo(() => listAirports(), [airportVersion])
  const [o, set] = useState<Options>(loadInitialOptions)
  useEffect(() => {
    if (!selectedAirport) return
    set(prev => (prev.airport === selectedAirport ? prev : { ...prev, airport: selectedAirport }))
  }, [selectedAirport])
  const airportMod = getAirport(o.airport)
  const seedDebouncer = useRef<ReturnType<typeof createUrlStateDebouncer> | null>(null)
  if (!seedDebouncer.current) seedDebouncer.current = createUrlStateDebouncer(200)

  const syncUrl = (next: Options, debounceSeed = false) => {
    if (typeof window === 'undefined') return
    const patch = {
      mode: next.mode,
      dur: next.mode === 'shift' ? next.duration : null,
      diff: next.mode === 'sandbox' ? null : next.difficulty,
      wx: next.preset,
      seed: /^[A-Z0-9]{8}$/.test(next.seed) ? next.seed : null,
      night: !!next.night,
      emg: !!next.emergencies,
      maint: !!next.maintenance,
      traffic: next.traffic,
    }
    if (debounceSeed) {
      seedDebouncer.current?.schedule(() => writeUrlState(patch))
    } else {
      seedDebouncer.current?.cancel()
      writeUrlState(patch)
    }
  }

  useEffect(() => () => seedDebouncer.current?.cancel(), [])

  const update = (patch: Partial<Options>, debounceSeed = false) => {
    const next = { ...o, ...patch }
    set(next)
    syncUrl(next, debounceSeed)
  }

  const sim = useMemo(
    () => createSimulation({ ...o, airport: airportMod.meta.id, seed: o.seed.padEnd(8, '0') }),
    [o, airportMod.meta.id],
  )
  useEffect(() => () => sim.dispose?.(), [sim])
  const s = sim.state
  const sandbox = o.mode === 'sandbox'
  const [extra, expand] = useState(false)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [initialSave] = useState<{ record: SavedShiftRecord | null; stale: boolean }>(() => {
    const rec = loadSavedShift()
    if (!rec) return { record: null, stale: false }
    const expectedSchema = typeof airportMod.data.schemaVersion === 'string' ? airportMod.data.schemaVersion : undefined
    const expectedHash = typeof airportMod.data.layoutHash === 'string' ? airportMod.data.layoutHash : undefined
    const sameAirport = rec.payload?.options?.airport?.toUpperCase() === airportMod.meta.id.toUpperCase()
    if (
      sameAirport &&
      ((expectedSchema && rec.payload.schemaVersion !== expectedSchema) ||
        (expectedHash && rec.payload.layoutHash !== expectedHash))
    ) {
      return { record: null, stale: true }
    }
    return { record: rec, stale: false }
  })
  const [staleSaveNotice, setStaleSaveNotice] = useState(initialSave.stale)
  const [tamperedSaveNotice, setTamperedSaveNotice] = useState(false)
  const [savedShift, setSavedShift] = useState<SavedShiftRecord | null>(initialSave.record)
  useEffect(() => {
    if (initialSave.stale) void clearSavedShiftSecure()
  }, [initialSave.stale])
  useEffect(() => {
    let active = true
    void loadSavedShiftSecure().then(res => {
      if (!active) return
      if (res.tampered) {
        setSavedShift(null)
        setTamperedSaveNotice(true)
        return
      }
      if (!res.record) return
      const expectedSchema = typeof airportMod.data.schemaVersion === 'string' ? airportMod.data.schemaVersion : undefined
      const expectedHash = typeof airportMod.data.layoutHash === 'string' ? airportMod.data.layoutHash : undefined
      const sameAirport = res.record.payload?.options?.airport?.toUpperCase() === airportMod.meta.id.toUpperCase()
      if (
        sameAirport &&
        ((expectedSchema && res.record.payload.schemaVersion !== expectedSchema) ||
          (expectedHash && res.record.payload.layoutHash !== expectedHash))
      ) {
        void clearSavedShiftSecure()
        setSavedShift(null)
        setStaleSaveNotice(true)
        return
      }
      setSavedShift(res.record)
    })
    return () => {
      active = false
    }
  }, [airportMod.data.layoutHash, airportMod.data.schemaVersion, airportMod.meta.id])
  const history = useMemo(() => restore<HistoryEntry[]>('history', []), [])
  const last = history[0]
  const [zoom, resetZoom] = useState(0)
  const [discardConfirm, setDiscardConfirm] = useState(false)
  const seedOK = /^[A-Z0-9]{8}$/.test(o.seed)
  const hasResume = !!(savedShift && resumeSaved)
  const isDefaultSetup =
    o.mode === 'shift' &&
    o.duration === 15 &&
    o.difficulty === 'practice' &&
    densityForTraffic(o.traffic) === 'light' &&
    o.preset === 'calm' &&
    !o.night &&
    !o.emergencies &&
    !o.maintenance
  const modeCtaLabel =
    o.mode === 'endless' ? 'Begin endless' : o.mode === 'sandbox' ? 'Start sandbox' : 'Start shift'
  const summaryLabel = isDefaultSetup
    ? 'First shift: 15 min Practice / Light / Clear'
    : `${o.mode === 'shift' ? `${o.duration}m ` : ''}${modes[o.mode]} / ${
        sandbox ? `${o.turnaroundRate ?? 1}x turn` : o.difficulty.charAt(0).toUpperCase() + o.difficulty.slice(1)
      } / ${TRAFFIC_DENSITY_LEVELS.find(l => l.id === densityForTraffic(o.traffic))?.label ?? 'Custom'} / ${
        o.preset === 'calm' ? 'Clear' : o.preset.charAt(0).toUpperCase() + o.preset.slice(1)
      }`

  useEffect(() => {
    if (!extra) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    const onClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        expand(false)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [extra])

  const hint = !seedOK
    ? 'Enter an 8-character seed.'
    : sandbox
      ? 'Live weather sliders, pause, and 30 s rewind.'
      : o.difficulty === 'practice'
        ? 'Pause anytime and 30 s rewind.'
        : o.difficulty === 'ranked'
          ? 'No rewinds. Autosaves every 5 min.'
          : 'No pause or rewind.'

  const activeRunways =
    s.runways
      .filter(r => r.active !== 'CLOSED')
      .map(r => r.id)
      .join(', ') || s.config
  const surfaceLabel =
    s.weather.surface.charAt(0) + s.weather.surface.slice(1).toLowerCase()
  const windLabel = wind(s.weather).replace(/\bKT\b/g, 'kt')
  const clockLabel =
    pad(Math.floor(s.zulu / 3600) % 24) + ':' + pad(Math.floor((s.zulu / 60) % 60)) + 'Z'

  const presetChips: [Options['preset'], IconName, string, string][] = [
    ['calm', 'sun', 'Clear', 'CAVOK, 11 kt westerly, visual conditions'],
    ['crosswind', 'wind', 'Windy', '20G29 kt gusty crosswind'],
    ['front', 'storm', 'Front', 'Passing weather front with shifting wind and rain'],
    ['fog', 'fog', 'Fog', '450 m RVR fog, low visibility procedures'],
  ]

  const resetToDefaults = () => {
    const nextOpts = { ...defaults, seed: seed() }
    set(nextOpts)
    syncUrl(nextOpts)
    expand(false)
  }

  return (
    <div className="launch ws-launch">
      <div className="ws-launch-bg">
        <Scope
          sim={sim}
          view="airport"
          selected=""
          onSelect={() => {}}
          prefs={o.night ? { ...prefs, theme: 'Night' } : prefs}
          camera={{ preset: 0, change: zoom }}
          preview
        />
      </div>

      <header className="ws-launch-top">
        <div
          className="ws-launch-corner ws-launch-brand"
          title={airportMod.meta.name + ' ' + airportMod.meta.towerCallsign}
        >
          <img className="ws-brand-logo" src="./alder-logo.svg" alt="Fly From ADLER" />
        </div>
        <nav className="ws-launch-corner ws-launch-nav" aria-label="Utilities">
          <button
            type="button"
            className="ws-launch-nav-btn"
            data-tip="Airport profile & BYOA"
            onClick={() => open('airport')}
          >
            Airport
          </button>
          <button type="button" className="ws-launch-nav-btn" onClick={() => open('history')}>
            History
          </button>
          <button type="button" className="ws-launch-nav-btn" onClick={() => open('settings')}>
            Settings
          </button>
        </nav>
      </header>

      <main className="ws-launch-main">
        <div className="ws-launch-hero" aria-label="Airport">
          <span>{airportMod.meta.name}</span>
          <small className="ws-launch-brief-meta">
            {airportMod.meta.id} · {activeRunways} · {windLabel} · {clockLabel}
          </small>
        </div>

        <section className="ws-launch-card" aria-label="Shift setup">
          <div className="ws-dock-meta">
            <div className="ws-dock-meta-left">
              <button
                type="button"
                className="secondary ws-tutorial-btn"
                onClick={() => start(TUTORIAL_OPTIONS)}
              >
                Learn with one arrival
              </button>
              {staleSaveNotice && !savedShift && (
                <div className="ws-resume-card" role="status">
                  <span className="ws-resume-label">Saved shift outdated for current layout</span>
                  <button
                    type="button"
                    className="ws-resume-discard"
                    title="Dismiss"
                    aria-label="Dismiss"
                    onClick={() => setStaleSaveNotice(false)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              )}

              {tamperedSaveNotice && !savedShift && (
                <div className="ws-resume-card" role="alert">
                  <span className="ws-resume-label">Saved shift failed integrity check and was blocked</span>
                  <button
                    type="button"
                    className="ws-resume-discard"
                    title="Clear damaged save"
                    aria-label="Clear damaged save"
                    onClick={() => {
                      void clearSavedShiftSecure()
                      setTamperedSaveNotice(false)
                    }}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              )}

              {hasResume && savedShift && resumeSaved && (
                <div className="ws-resume-card">
                  <span className="ws-resume-label">Saved shift · {savedShift.meta.airport}</span>
                  <span className="ws-resume-seed">{savedShift.meta.seed}</span>
                  <span className="ws-resume-progress v3-num">
                    {pad(Math.floor(savedShift.meta.zulu / 3600) % 24)}:
                    {pad(Math.floor((savedShift.meta.zulu / 60) % 60))}Z · {savedShift.meta.movements} mv ·{' '}
                    {Math.round(savedShift.meta.safety)}%
                  </span>
                  <button
                    type="button"
                    className="primary block ws-resume-btn"
                    onClick={() => resumeSaved(savedShift)}
                  >
                    Continue saved shift
                  </button>
                  {discardConfirm ? (
                    <span className="ws-resume-confirm" role="group" aria-label="Confirm discard saved shift">
                      <span>Discard?</span>
                      <button
                        type="button"
                        className="ws-resume-confirm-keep"
                        onClick={() => setDiscardConfirm(false)}
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        className="ws-resume-confirm-drop"
                        onClick={() => {
                          setDiscardConfirm(false)
                          clearSavedShift()
                          void clearSavedShiftSecure()
                          setSavedShift(null)
                        }}
                      >
                        Discard
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="ws-resume-discard"
                      title="Discard saved shift"
                      aria-label="Discard saved shift"
                      onClick={() => setDiscardConfirm(true)}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                </div>
              )}

              {last && !savedShift && (
                <button
                  type="button"
                  className="ws-replay-btn"
                  title="Replay previous shift with the same seed and weather"
                  onClick={() => start(last.options)}
                >
                  <span>Replay previous shift</span>
                  <span className="ws-replay-meta">
                    {last.options.airport} {!last.completed && last.movements === 0 ? '· Incomplete' : `${last.score} pts`}
                  </span>
                </button>
              )}
            </div>

            <div className="ws-field-brief" aria-label="Current conditions">
              <WindRose dir={s.weather.windDir} />
              <div className="ws-brief-pair" data-tip={'ATIS ' + atisWord(s.weather.atis)}>
                <span>Wind</span>
                <strong>{windLabel}</strong>
              </div>
              <div className="ws-brief-pair" data-tip="Active runway configuration">
                <span>Runways</span>
                <strong>{activeRunways}</strong>
              </div>
              <div
                className="ws-brief-pair"
                data-tip={
                  s.weather.lvp
                    ? 'Low visibility procedures'
                    : s.weather.vmc
                      ? 'Visual conditions'
                      : 'Instrument conditions'
                }
              >
                <span>Conditions</span>
                <strong>
                  {surfaceLabel} {s.weather.temperature.toFixed(0)}°C
                </strong>
              </div>
              <div className="ws-brief-pair">
                <span>Clock</span>
                <strong>{clockLabel}</strong>
              </div>
              <button
                type="button"
                className="ws-brief-reset"
                onClick={() => resetZoom(n => n + 1)}
                data-tip="Reset airfield camera"
                aria-label="Reset map view"
              >
                <Icon name="focus" size={13} />
                <span>Reset view</span>
              </button>
            </div>
          </div>

          {sandbox && (
            <div className="ws-sandbox-row">
              <Sliders
                weather={s.weather}
                set={patch => update({ weather: { ...o.weather, ...patch } })}
              />
            </div>
          )}

          <div className="ws-launch-strip">
            {availableAirports.length > 1 && (
              <div className="ws-ctrl">
                <span>Airport</span>
                <Segment
                  label="Airport"
                  choices={availableAirports.map(a => [a.meta.id, a.meta.id])}
                  value={airportMod.meta.id}
                  onChange={airport => {
                    onSelectAirport?.(airport)
                    update({
                      airport,
                      ...(getAirport(airport).data.strips.length <= 1 ? { maintenance: false } : {}),
                    })
                  }}
                />
              </div>
            )}

            <div className="ws-ctrl">
              <span>Traffic</span>
              <Segment<'light' | 'medium' | 'heavy' | 'ultra'>
                label="Traffic density"
                value={densityForTraffic(o.traffic)}
                choices={TRAFFIC_DENSITY_LEVELS.map(l => [l.id, l.label])}
                onChange={tier => update({ trafficDensity: tier, traffic: trafficForDensity(tier) })}
              />
            </div>

            <div className="ws-ctrl">
              <span>Mode</span>
              <Segment<Options['mode']>
                label="Mode"
                value={o.mode}
                choices={[
                  ['shift', 'Shift'],
                  ['endless', 'Endless'],
                  ['sandbox', 'Sandbox'],
                ]}
                onChange={mode =>
                  update({
                    mode,
                    turnaroundRate: 1,
                    difficulty: mode === 'sandbox' ? 'practice' : o.difficulty,
                    weather: undefined,
                  })
                }
              />
            </div>

            {o.mode === 'shift' && (
              <div className="ws-ctrl">
                <span>Duration</span>
                <Segment<15 | 30 | 60>
                  value={o.duration}
                  choices={[
                    [15, '15m'],
                    [30, '30m'],
                    [60, '60m'],
                  ]}
                  onChange={duration => update({ duration })}
                  label="Duration"
                />
              </div>
            )}

            {sandbox ? (
              <div className="ws-ctrl">
                <span>Turnaround</span>
                <Segment<1 | 2>
                  label="Turnaround speed"
                  choices={[
                    [1, '1x'],
                    [2, '2x'],
                  ]}
                  value={o.turnaroundRate ?? 1}
                  onChange={turnaroundRate => update({ turnaroundRate })}
                />
              </div>
            ) : (
              <div className="ws-ctrl">
                <span>Difficulty</span>
                <Segment<Options['difficulty']>
                  label="Difficulty"
                  value={o.difficulty}
                  choices={[
                    ['practice', 'Practice'],
                    ['ranked', 'Ranked'],
                    ['hardcore', 'Hardcore'],
                  ]}
                  onChange={difficulty => update({ difficulty })}
                />
              </div>
            )}

            <div className="ws-ctrl">
              <span>Weather</span>
              <div className="mac-tab-track mac-tab-track-fill" role="group" aria-label="Weather preset">
                {presetChips.map(([id, icon, label, tip]) => (
                  <button
                    key={id}
                    type="button"
                    className={'mac-tab-btn' + (o.preset === id ? ' active' : '')}
                    aria-pressed={o.preset === id}
                    title={tip}
                    onClick={() => update({ preset: id, weather: undefined })}
                  >
                    <Icon name={icon} size={13} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="ws-strip-spacer" />

            <div className="ws-strip-actions" ref={popoverRef}>
              <button
                type="button"
                className="ws-more-btn"
                aria-expanded={extra}
                aria-controls="launch-more-popover"
                onClick={() => expand(v => !v)}
              >
                <span>More options</span>
                <span className={extra ? 'ws-more-chevron open' : 'ws-more-chevron'} aria-hidden="true">
                  <Icon name="expand" size={12} />
                </span>
              </button>

              {extra && (
                <div
                  id="launch-more-popover"
                  className="ws-more-popover"
                  role="region"
                  aria-label="More options"
                >
                  <div className="ws-pop-toggles">
                    <Toggle label="Night" checked={!!o.night} set={night => update({ night })} />
                    <Toggle
                      label="Emergencies"
                      checked={!!o.emergencies}
                      set={emergencies => update({ emergencies })}
                    />
                    {airportMod.data.strips.length > 1 && (
                      <Toggle
                        label="Single runway"
                        checked={!!o.maintenance}
                        set={maintenance => update({ maintenance })}
                      />
                    )}
                  </div>

                  <div className="ws-pop-seed">
                    <label htmlFor="launch-seed">Seed</label>
                    <input
                      id="launch-seed"
                      aria-invalid={!seedOK}
                      spellCheck={false}
                      autoComplete="off"
                      maxLength={8}
                      value={o.seed}
                      onChange={e =>
                        update({ seed: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '') }, true)
                      }
                    />
                    <IButton label="Random seed" icon="shuffle" onClick={() => update({ seed: seed() })} />
                  </div>
                  {!seedOK && (
                    <p className="ws-pop-error" role="status">
                      Enter an 8-character seed.
                    </p>
                  )}

                  {typeof location !== 'undefined' && new URLSearchParams(location.search).has('performance') && (
                    <div className="ws-pop-toggles">
                      <Toggle
                        label="Performance monitor"
                        checked={showBudget}
                        set={next => {
                          enableBudget(next)
                          update({})
                        }}
                      />
                    </div>
                  )}

                  <div className="ws-pop-customise">
                    <span className="ws-pop-customise-label">Airports</span>
                    <div className="ws-pop-customise-actions">
                      <button
                        type="button"
                        className="ws-pop-action"
                        data-tip="Bring your own airport"
                        aria-label="BYOA — Bring your own airport"
                        onClick={() => {
                          expand(false)
                          open('customise')
                        }}
                      >
                        BYOA
                      </button>
                      <a className="ws-pop-link" href="./build-airport.html">
                        Guide
                      </a>
                    </div>
                  </div>

                  <div className="ws-pop-foot">
                    <button
                      type="button"
                      className="ws-pop-reset"
                      title="Reset to 15 min practice Clear"
                      onClick={resetToDefaults}
                    >
                      Reset defaults
                    </button>
                  </div>
                </div>
              )}

              <button
                type="button"
                className={(hasResume ? 'secondary' : 'primary') + ' block start'}
                disabled={!seedOK}
                title={hint}
                onClick={() => start(o)}
              >
                {modeCtaLabel}
              </button>
            </div>
          </div>
          <div className="ws-launch-summary-bar" role="status">
            <span className="ws-launch-summary-text">{summaryLabel}</span>
            {!seedOK && (
              <span className="ws-launch-summary-error">Enter an 8-character seed in More options.</span>
            )}
          </div>
          <footer className="ws-launch-footer" aria-label="Documentation and legal">
            <a href="./features.html">Features</a>
            <a href="./how-to-play.html">How to play</a>
            <a href="./architecture.html">Architecture and internals</a>
            <a href="./privacy.html">Privacy policy</a>
          </footer>
        </section>
      </main>
    </div>
  )
}
