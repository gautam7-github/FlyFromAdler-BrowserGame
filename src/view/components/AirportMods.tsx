import { useState } from 'react'
import type { Airport } from '../../model'
import { download } from '../../controller/core'
import { installLayout, modified, original, resetLayout } from '../../controller/airport/airport'
import { enableBudget, showBudget } from './BudgetPanel'
import { Toggle } from './Chrome'

export function AirportMods({ airport, onChange }: { airport: Airport; onChange?: () => void }) {
  const [note, setNote] = useState('')
  const [dragging, drag] = useState(false)
  const perfEnabled = typeof location !== 'undefined' && new URLSearchParams(location.search).has('performance')

  async function apply(file?: File) {
    if (!file) return
    try {
      if (!/\.json$/i.test(file.name) || file.size > 1048576) {
        throw Error('Choose a JSON file up to 1 MB.')
      }
      installLayout(airport, await file.text())
      setNote('Layout active until reset or reload.')
      onChange?.()
    } catch (e) {
      setNote(e instanceof Error ? 'Not loaded: ' + e.message : 'Not loaded. Check the file format.')
    }
  }

  return (
    <div
      className={'mod-drop' + (dragging ? ' dragging' : '')}
      onDragOver={e => {
        e.preventDefault()
        drag(true)
      }}
      onDragLeave={() => drag(false)}
      onDrop={e => {
        e.preventDefault()
        drag(false)
        void apply(e.dataTransfer.files[0])
      }}
    >
      <label>
        Drop custom {airport} layout or <strong>browse</strong>
        <input
          type="file"
          accept=".json,application/json"
          onChange={e => {
            void apply(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      <button
        type="button"
        onClick={() => download(airport + '.json', JSON.stringify(original(airport), null, 2), 'application/json')}
      >
        Download template
      </button>
      {modified(airport) && (
        <button
          type="button"
          onClick={() => {
            resetLayout(airport)
            setNote('Default layout restored.')
            onChange?.()
          }}
        >
          Reset layout
        </button>
      )}
      {perfEnabled && (
        <Toggle
          label="Performance monitor"
          checked={showBudget}
          set={next => enableBudget(next)}
        />
      )}
      {note && <small role="status">{note}</small>}
    </div>
  )
}
