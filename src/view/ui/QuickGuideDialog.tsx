import { Dialog } from '../components/Chrome'

export interface QuickGuideDialogProps {
  onClose: () => void
  onStartTutorial?: () => void
}

/**
 * TU01 Quick Guide: static reference separated cleanly from the live 9-step TU02 tutorial.
 */
export function QuickGuideDialog({ onClose, onStartTutorial }: QuickGuideDialogProps) {
  return (
    <Dialog title="Quick guide" close={onClose}>
      <div className="v3-quick-guide">
        <section>
          <h3>Keyboard shortcuts</h3>
          <dl className="v3-qg-grid">
            <dt><kbd>Space</kbd></dt><dd>Pause or resume (yields when a button, tab, or input is focused)</dd>
            <dt><kbd>Tab</kbd></dt><dd>Select next flight needing action</dd>
            <dt><kbd>/</kbd></dt><dd>Open command line (draft stays bound to its target)</dd>
            <dt><kbd>Cmd/Ctrl</kbd>+<kbd>K</kbd></dt><dd>Open Find palette</dd>
            <dt><kbd>Cmd/Ctrl</kbd>+<kbd>S</kbd></dt><dd>Save shift (encrypted IndexedDB, localStorage fallback)</dd>
            <dt><kbd>C</kbd> / <kbd>L</kbd> / <kbd>K</kbd></dt><dd>Clear to land / Line up &amp; wait / Clear for takeoff</dd>
            <dt><kbd>P</kbd> / <kbd>T</kbd> / <kbd>X</kbd></dt><dd>Approve pushback / Taxi / Cross runway</dd>
            <dt><kbd>G</kbd> / <kbd>A</kbd></dt><dd>Go around / Abort takeoff</dd>
            <dt><kbd>R</kbd> / <kbd>V</kbd></dt><dd>Toggle radar console (Expert) / Cycle vector length</dd>
            <dt><kbd>1</kbd> / <kbd>2</kbd> / <kbd>3</kbd></dt><dd>Switch camera preset (Radar / 4 NM / Threshold)</dd>
            <dt><kbd>Esc</kbd></dt><dd>Close composer or deselect aircraft</dd>
          </dl>
        </section>

        <section>
          <h3>Receipt states</h3>
          <p className="v3-qg-note">
            Readback check is <strong>not</strong> accepted compliance. Verify mismatches before moving on.
            Acknowledge in the urgent alert lane silences only the UI badge — it never clears emergencies,
            TCAS advisories, or runway alerts.
          </p>
          <p className="v3-qg-note">
            States: <strong>Ready</strong> · <strong>Queued</strong> · <strong>Sending</strong> ·{' '}
            <strong>Readback check</strong> · <strong>Accepted</strong> · <strong>Monitoring</strong> ·{' '}
            <strong>Rejected</strong> · <strong>Cancelled</strong>.
          </p>
        </section>

        <section>
          <h3>Turnaround identity rotation</h3>
          <p className="v3-qg-note">
            When an arrival completes its stand turnaround, the same airframe recycles into its paired
            outbound departure callsign shown in the Timetable. Expect the callsign to change at pushback.
          </p>
        </section>

        <section>
          <h3>Modal freeze rules</h3>
          <p className="v3-qg-note">
            In Practice and Ranked, opening Settings, Weather, History, Reload, or End pauses the clock.
            In Hardcore, the simulation keeps running.
          </p>
        </section>

        <div className="cta-row">
          {onStartTutorial && (
            <button type="button" className="secondary" onClick={onStartTutorial}>
              Learn with one arrival
            </button>
          )}
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </Dialog>
  )
}
