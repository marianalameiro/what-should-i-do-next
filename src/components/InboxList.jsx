import { useState, useEffect } from 'react'
import { Trash2 } from 'lucide-react'
import { loadInbox, removeFromInbox } from '../utils/inbox'
import { loadBoards, addCard } from '../utils/boards'

function sendToToday(text) {
  let list = []
  try { const v = JSON.parse(localStorage.getItem('extra-tasks') || '[]'); if (Array.isArray(v)) list = v } catch {}
  const now = new Date()
  list.push({
    id: 'extra-' + Date.now(), label: text, isExtra: true,
    emoji: null, mins: null, recurrence: null,
    createdDow: now.getDay(), createdDate: now.toDateString(),
  })
  localStorage.setItem('extra-tasks', JSON.stringify(list))
}

export default function InboxList() {
  const [items, setItems] = useState(() => loadInbox())
  const [boards, setBoards] = useState(() => loadBoards())

  useEffect(() => {
    const refresh = () => { setItems(loadInbox()); setBoards(loadBoards()) }
    window.addEventListener('inbox-updated', refresh)
    window.addEventListener('cloud-sync-updated', refresh)
    return () => {
      window.removeEventListener('inbox-updated', refresh)
      window.removeEventListener('cloud-sync-updated', refresh)
    }
  }, [])

  if (items.length === 0) return null

  const toToday = it => { sendToToday(it.text); removeFromInbox(it.id) }
  const toBoard = (it, boardId) => {
    const b = boards.find(x => x.id === boardId)
    if (!b || !b.columns[0]) return
    addCard(b.id, b.columns[0].id, it.text)
    removeFromInbox(it.id)
  }

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-header">
        <span className="card-title">📥 Caixa de entrada ({items.length})</span>
      </div>
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {items.map(it => (
          <div key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 'var(--r)', border: '1px solid var(--gray-100)' }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--t-body)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.text}</span>
            <button className="btn btn-secondary" onClick={() => toToday(it)}>Hoje</button>
            {boards.length > 0 && (
              <select className="form-input" style={{ width: 130 }} value=""
                onChange={e => { if (e.target.value) toBoard(it, e.target.value) }}>
                <option value="">Quadro…</option>
                {boards.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
            <button className="btn btn-ghost" title="Apagar" onClick={() => removeFromInbox(it.id)}><Trash2 size={13} /></button>
          </div>
        ))}
      </div>
    </div>
  )
}
