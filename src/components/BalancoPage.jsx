import { useState, lazy, Suspense } from 'react'

const StudyHours = lazy(() => import('./StudyHours'))
const StatsPage = lazy(() => import('./StatsPage'))

const SECTIONS = [
  ['hours', '⏱️ Horas'],
  ['stats', '📊 Estatísticas'],
]

export default function BalancoPage({ settings, onOpenCadeira, initial = 'hours' }) {
  const [section, setSection] = useState(initial)
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        {SECTIONS.map(([id, label]) => (
          <button key={id} className={section === id ? 'btn btn-primary' : 'btn btn-secondary'} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </div>
      <Suspense fallback={null}>
        {section === 'hours'
          ? <StudyHours settings={settings} />
          : <StatsPage settings={settings} onOpenCadeira={onOpenCadeira} />}
      </Suspense>
    </div>
  )
}
