import { loadBoards } from '../utils/boards'

const DAYS_AHEAD = 30

function readExams() {
  try {
    const v = JSON.parse(localStorage.getItem('exams') || '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

export function getUpcomingDeadlines() {
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const daysTo = d => Math.round((new Date(d + 'T00:00:00') - start) / 86400000)
  const items = []

  readExams().forEach(e => {
    if (!e.date) return
    const d = daysTo(e.date)
    if (d < 0 || d > DAYS_AHEAD) return
    items.push({ key: 'e' + e.id, kind: 'exam', title: (e.type || 'Prazo') + ' · ' + (e.subject || ''), where: 'Exames', date: e.date, days: d })
  })

  loadBoards().forEach(b => {
    const lastCol = b.columns[b.columns.length - 1]
    b.cards.forEach(c => {
      if (!c.date || (lastCol && c.columnId === lastCol.id)) return
      const d = daysTo(c.date)
      if (d > DAYS_AHEAD) return
      const col = b.columns.find(x => x.id === c.columnId)
      items.push({ key: 'c' + c.id, kind: 'card', title: c.title, where: b.name + (col ? ' · ' + col.name : ''), date: c.date, days: d, boardId: b.id, cardId: c.id })
    })
  })

  return items.sort((a, b) => a.days - b.days)
}

export default function UpcomingDeadlines({ onNavigate }) {
  const items = getUpcomingDeadlines()
  if (items.length === 0) return null
  const shown = items.slice(0, 8)

  const open = it => {
    if (it.kind === 'card') {
      try { sessionStorage.setItem('boards-open', JSON.stringify({ boardId: it.boardId, cardId: it.cardId })) } catch {}
      onNavigate('boards')
    } else onNavigate('exams')
  }
  const label = d => (d < 0 ? 'há ' + -d + (d === -1 ? ' dia' : ' dias') : d === 0 ? 'hoje' : d === 1 ? 'amanhã' : 'em ' + d + ' dias')

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-header"><span className="card-title">Próximos prazos</span></div>
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {shown.map(it => (
          <div key={it.key} onClick={() => open(it)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '6px 8px', borderRadius: 'var(--r)', border: '1px solid var(--gray-100)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontWeight: 600, fontSize: 'var(--t-body)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</p>
              <p style={{ margin: 0, fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>{it.where}</p>
            </div>
            <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: it.days < 0 ? '#dc2626' : it.days <= 3 ? '#d97706' : 'var(--gray-500)', whiteSpace: 'nowrap' }}>
              {new Date(it.date + 'T12:00:00').toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })} · {label(it.days)}
            </span>
          </div>
        ))}
        {items.length > shown.length && <p style={{ margin: 0, fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>+ {items.length - shown.length} mais</p>}
      </div>
    </div>
  )
}
