import { useStored } from './lib/useStored'
import TimeZones from './tabs/TimeZones'
import Workday from './tabs/Workday'

type Tab = 'zones' | 'workday'

export default function App() {
  const [tab, setTab] = useStored<Tab>('tab', 'zones')
  const [h12, setH12] = useStored<boolean>('h12', false)

  return (
    <div className="app">
      <header className="top">
        <h1>
          <span className="logo">⏱</span> onTime
        </h1>
        <nav className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'zones'} onClick={() => setTab('zones')}>
            World time
          </button>
          <button role="tab" aria-selected={tab === 'workday'} onClick={() => setTab('workday')}>
            Workday planner
          </button>
        </nav>
        <label className="toggle">
          <input type="checkbox" checked={h12} onChange={(e) => setH12(e.target.checked)} />
          12-hour
        </label>
      </header>
      <main>{tab === 'zones' ? <TimeZones h12={h12} /> : <Workday h12={h12} />}</main>
    </div>
  )
}
