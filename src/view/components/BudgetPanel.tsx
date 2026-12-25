import { useEffect, useState } from 'react'
import { reportBudget, resetBudget } from '../../controller/telemetry/frameBudget'

const hasPerformanceFlag = () =>
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('performance')

export let showBudget = false
export function enableBudget(next: boolean) {
  showBudget = next
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('twr:budget-visibility', { detail: next }))
}

export function BudgetPanel() {
  const perfEnabled = hasPerformanceFlag()
  const [visible, setVisible] = useState(() => perfEnabled)
  const [sample, setSample] = useState(reportBudget)

  useEffect(() => {
    if (!perfEnabled) {
      setVisible(false)
      return
    }
    const onVisibility = (e: Event) => {
      const detail = (e as CustomEvent<boolean>).detail
      if (typeof detail === 'boolean') setVisible(detail)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F8' && !e.repeat) {
        e.preventDefault()
        setVisible(x => !x)
      }
    }
    window.addEventListener('twr:budget-visibility', onVisibility)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('twr:budget-visibility', onVisibility)
      window.removeEventListener('keydown', onKey)
    }
  }, [perfEnabled])

  useEffect(() => {
    if (!perfEnabled || !visible) return
    resetBudget()
    const task = setInterval(() => setSample(reportBudget()), 750)
    return () => clearInterval(task)
  }, [perfEnabled, visible])

  if (!perfEnabled || !visible) return null

  return (
    <button
      type="button"
      className="budget-panel"
      title="Hide performance monitor (F8)"
      onClick={() => setVisible(false)}
    >
      <span>{sample.aircraft} aircraft</span>
      <span>{sample.fps} fps</span>
      <span>{sample.intervalP95} ms frame</span>
      <span>{sample.cpuP95} ms work</span>
      {sample.heapMB !== null && <span>{sample.heapMB} MB memory</span>}
    </button>
  )
}
