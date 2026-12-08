import { useEffect, useState } from 'react'
import { getScheduledTopicsForDate, markScheduledTopicReviewed } from '../lib/examSchedule'

const MAX_VISIBLE = 5

function daysLate(due) {
  const d = new Date(`${due}T12:00:00`)
  const t = new Date(); t.setHours(12, 0, 0, 0)
  return Math.round((t - d) / 86400000)
}

export default function PendingReviews({ settings }) {
  const [items, setItems] = useState(() => settings?.examSeason ? getScheduledTopicsForDate() : [])
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setItems(settings?.examSeason ? getScheduledTopicsForDate() : [])
  }, [settings?.examSeason])

  const open = new Map((settings?.subjects || []).filter(s => !s.closed).flatMap(s => [[s.key, s], [s.name, s], [s.label, s]]))
  const visibleItems = settings?.examSeason ? items.filter(item => open.has(item.subject)) : []
  if (visibleItems.length === 0) return null

  const visible = showAll ? visibleItems : visibleItems.slice(0, MAX_VISIBLE)

  return (
    <div style={{ margin: '14px 0 6px' }}>
      <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-500)', marginBottom: 8 }}>
        Rever hoje · {visibleItems.length}
      </p>
      <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: '0 0 8px' }}>
        Tenta recordar cada tópico antes de consultar os apontamentos.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {visible.map(r => {
          const s = open.get(r.subject)
          return (
            <div key={`${r.subject}-${r.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--white)', border: '1px solid var(--gray-200)', borderRadius: 'var(--r)' }}>
              <button
                aria-label={`Marcar revisão de ${r.name || r.topicName} como feita`}
                onClick={() => {
                  try {
                    setItems(markScheduledTopicReviewed(new Date(), r))
                    setError('')
                  } catch {
                    setError('Não foi possível atualizar o calendário. Tenta novamente.')
                  }
                }}
                style={{ width: 22, height: 22, borderRadius: '50%', border: `2px solid ${s.color}`, background: 'transparent', cursor: 'pointer', flexShrink: 0, padding: 0 }}
              />
              <span style={{ fontSize: '1rem' }}>{s.emoji}</span>
              <span style={{ flex: 1, fontSize: 'var(--t-body)', fontWeight: 600, color: 'var(--gray-800)' }}>{r.name || r.topicName}</span>
              <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', whiteSpace: 'nowrap' }}>{s.name}</span>
            </div>
          )
        })}
      </div>
      {error && <p role="alert" style={{ color: 'var(--red-500)', fontSize: 'var(--t-caption)', margin: '8px 0 0' }}>{error}</p>}
      {visibleItems.length > MAX_VISIBLE && (
        <button onClick={() => setShowAll(v => !v)} style={{ marginTop: 6, background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--t-caption)', fontWeight: 600, color: 'var(--gray-500)', padding: 0 }}>
          {showAll ? 'Mostrar menos' : `Ver mais ${visibleItems.length - MAX_VISIBLE}`}
        </button>
      )}
    </div>
  )
}
