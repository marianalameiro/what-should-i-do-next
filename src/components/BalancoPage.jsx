import { lazy, Suspense } from 'react'
import { BestHoursTip } from './BestHours'

const StudyHours = lazy(() => import('./StudyHours'))
const StatsPage = lazy(() => import('./StatsPage'))

export default function BalancoPage({ settings, onOpenCadeira }) {
  return (
    <div className="fade-in">
      <div className="page-header" style={{ marginBottom: 12 }}>
        <h1>Balanço</h1>
      </div>
      <BestHoursTip />
      <Suspense fallback={null}>
        <StudyHours settings={settings} embedded />
        <StatsPage settings={settings} onOpenCadeira={onOpenCadeira} embedded />
      </Suspense>
    </div>
  )
}
