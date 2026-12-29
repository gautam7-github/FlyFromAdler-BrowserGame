import React, { useState } from 'react'
import {
  evaluateDirectionGuard,
  evaluateModeGuard,
  evaluateSwapGuard,
  planSegregatedPreset,
  runwayStatusLabel,
  stripDisplayName,
  stripEnds,
} from '../../controller/runwayGuards'
import type { Preferences } from '../../controller/core'
import type { Runway, Simulation } from '../../model/types'
import { lightCircuits, lightLevel } from '../canvas/lighting'
import { Toggle } from './primitives'

const MODE_CHOICES: ReadonlyArray<readonly [Runway['active'], string]> = [
  ['CLOSED', 'Off'],
  ['ARR', 'Arr'],
  ['DEP', 'Dep'],
  ['MIX', 'Mixed'],
]

export function AlderRunwayPanel({
  sim,
  prefs,
  setPrefs,
  notify,
}: {
  sim: Simulation
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  notify?: (msg: string) => void
}) {
  const [, redraw] = useState(0)
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const s = sim.state

  const emit = (ok: boolean, message: string) => {
    setFeedback({ ok, text: message })
    notify?.(message)
    redraw(n => n + 1)
  }

  const swapGuard = evaluateSwapGuard(s)
  const segSteps = planSegregatedPreset(s.runways)
  const lightValues = lightCircuits.map(([key]) => lightLevel(prefs[key]))
  const uniformLight = lightValues.every(v => v === lightValues[0]) ? lightValues[0] : 0

  function applySegregated() {
    if (!segSteps.length) {
      emit(true, `Already segregated (${s.runways[0]?.id} ARR / ${s.runways[1]?.id} DEP).`)
      return
    }
    for (const step of segSteps) {
      if (!sim.setRunwayMode) {
        emit(false, 'Runway mode control unavailable.')
        return
      }
      const res = sim.setRunwayMode(step.runwayId, step.mode)
      if (!res.ok) {
        emit(false, res.message)
        return
      }
    }
    emit(true, `Segregated: ${s.runways[0]?.id} Arr / ${s.runways[1]?.id} Dep.`)
  }

  function applyAllLights(step: number) {
    const next = { ...prefs }
    for (const [key] of lightCircuits) next[key] = step
    setPrefs(next)
  }

  return (
    <div className="v3-rwy-panel">
      <div className="v3-settings-list">
        <Toggle
          label="Receive arriving aircraft"
          checked={!s.arrivalsPaused}
          onChange={enabled => {
            const res = sim.setArrivalsEnabled?.(enabled)
            if (res) emit(res.ok, res.message)
          }}
        />
      </div>

      <div className="v3-rwy-actions">
        <button
          type="button"
          className="secondary v3-rwy-action-btn"
          title={swapGuard.allowed ? 'Reverse active configuration across all runways.' : swapGuard.reason}
          onClick={() => {
            const res = sim.changeConfiguration()
            emit(res.ok, res.message)
          }}
        >
          Swap direction ({s.config})
        </button>
        {s.runways.length >= 2 && (
          <button
            type="button"
            className="secondary v3-rwy-action-btn"
            disabled={segSteps.length === 0}
            title={`Set ${s.runways[0].id} to Arr and ${s.runways[1].id} to Dep.`}
            onClick={applySegregated}
          >
            {segSteps.length === 0 ? 'Segregated active' : `Set ${s.runways[0].id} Arr / ${s.runways[1].id} Dep`}
          </button>
        )}
      </div>

      {!swapGuard.allowed && (
        <p className="v3-rwy-guard-note">{swapGuard.reason}</p>
      )}

      {feedback && (
        <p
          className={`v3-rwy-feedback ${feedback.ok ? 'is-ok' : 'is-err'}`}
          role={feedback.ok ? 'status' : 'alert'}
        >
          {feedback.text}
        </p>
      )}

      <div className="v3-rwy-cards">
        {s.runways.map((r, i) => {
          const ends = stripEnds(r)
          const badge = runwayStatusLabel(r)
          const blockedModes = MODE_CHOICES.map(([m]) => evaluateModeGuard(s, r, m)).find(g => !g.allowed)
          const blockedDir = ends.map(e => evaluateDirectionGuard(s, r, e.id)).find(g => !g.allowed)
          const cardNote = blockedDir?.reason || blockedModes?.reason || ''
          return (
            <section key={r.id + '-' + r.reciprocal} className="v3-rwy-card">
              <header className="v3-rwy-card-head">
                <div>
                  <strong>{stripDisplayName(r, i)}</strong>
                  <div className="v3-rwy-metrics v3-num">
                    <span>{r.headwind >= 0 ? `HW ${Math.round(r.headwind)}` : `TW ${Math.round(-r.headwind)}`} kt</span>
                    <span>XW {Math.round(Math.abs(r.crosswind))} kt</span>
                    <span>TORA {Math.round(r.tora)} m</span>
                    <span>LDA {Math.round(r.lda)} m</span>
                  </div>
                </div>
                <span className={`v3-rwy-pill tone-${badge.tone}`}>{badge.text}</span>
              </header>

              <div className="field">
                <span>Direction</span>
                <div className="mac-tab-track mac-tab-track-fill" role="group" aria-label={`Runway ${i + 1} direction`}>
                  {ends.map(end => {
                    const g = evaluateDirectionGuard(s, r, end.id)
                    const active = r.id === end.id
                    return (
                      <button
                        key={end.id}
                        type="button"
                        className={'mac-tab-btn' + (active ? ' active' : '')}
                        aria-pressed={active}
                        title={g.allowed ? `${end.id} (${end.label})` : g.reason}
                        onClick={() => {
                          const res = sim.setRunwayDirection?.(r.id, end.id)
                          if (res) emit(res.ok, res.message)
                        }}
                      >
                        {end.id} ({end.label})
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="field">
                <span>Operations mode ({r.id})</span>
                <div className="mac-tab-track mac-tab-track-fill" role="group" aria-label={`Runway ${r.id} mode`}>
                  {MODE_CHOICES.map(([mode, label]) => {
                    const g = evaluateModeGuard(s, r, mode)
                    const active = r.active === mode
                    return (
                      <button
                        key={mode}
                        type="button"
                        className={'mac-tab-btn' + (active ? ' active' : '')}
                        aria-pressed={active}
                        title={g.allowed ? `${r.id} ${label}` : g.reason}
                        onClick={() => {
                          const res = sim.setRunwayMode?.(r.id, mode)
                          if (res) emit(res.ok, res.message)
                        }}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {cardNote && <p className="v3-rwy-card-note">{cardNote}</p>}
            </section>
          )
        })}
      </div>

      <section className="v3-rwy-lights" aria-labelledby="rwy-lights-heading">
        <div className="v3-rwy-lights-head">
          <h3 id="rwy-lights-heading">Airfield lights</h3>
          <small>Simulated fixtures; safety stop-bars stay active.</small>
        </div>

        <div className="field">
          <span>All circuits</span>
          <div className="mac-tab-track mac-tab-track-fill" role="group" aria-label="All airfield light circuits">
            {[1, 2, 3, 4, 5].map(step => (
              <button
                key={step}
                type="button"
                className={'mac-tab-btn' + (uniformLight === step ? ' active' : '')}
                aria-pressed={uniformLight === step}
                onClick={() => applyAllLights(step)}
              >
                {step}
              </button>
            ))}
          </div>
        </div>

        {lightCircuits.map(([key, label]) => {
          const val = lightLevel(prefs[key])
          return (
            <div className="field" key={key}>
              <span>{label}</span>
              <div className="mac-tab-track mac-tab-track-fill" role="group" aria-label={label}>
                {[1, 2, 3, 4, 5].map(step => (
                  <button
                    key={step}
                    type="button"
                    className={'mac-tab-btn' + (val === step ? ' active' : '')}
                    aria-pressed={val === step}
                    onClick={() => setPrefs({ ...prefs, [key]: step })}
                  >
                    {step}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
