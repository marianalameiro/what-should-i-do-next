import { useState, useEffect } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { BOARD_TEMPLATES, loadBoards, saveBoards, createBoard, addCard, updateCard, moveCard, removeCard, removeBoard, addColumn } from '../utils/boards'

const readPending = () => { try { return JSON.parse(sessionStorage.getItem('boards-open') || 'null') } catch { return null } }

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

export default function BoardsPage({ settings }) {
  const [boards, setBoards] = useState(() => loadBoards())
  const [activeId, setActiveId] = useState(() => readPending()?.boardId || loadBoards()[0]?.id || null)
  const [dragId, setDragId] = useState(null)
  const [overCol, setOverCol] = useState(null)
  const [openId, setOpenId] = useState(() => readPending()?.cardId || null)
  const [drafts, setDrafts] = useState({})
  const [newCol, setNewCol] = useState('')
  const [newItem, setNewItem] = useState('')
  const subjects = settings?.subjects || []

  const refresh = () => setBoards(loadBoards())
  useEffect(() => { try { sessionStorage.removeItem('boards-open') } catch {} }, [])
  useEffect(() => {
    window.addEventListener('cloud-sync-updated', refresh)
    return () => window.removeEventListener('cloud-sync-updated', refresh)
  }, [])

  const board = boards.find(b => b.id === activeId) || boards[0] || null
  const edit = fn => { saveBoards(loadBoards().map(b => (b.id === board.id ? fn(b) : b))); refresh() }
  const openCard = board?.cards.find(c => c.id === openId) || null
  const today = new Date(); today.setHours(0, 0, 0, 0)

  const newBoard = key => { const b = createBoard(key); refresh(); setActiveId(b.id); setOpenId(null) }
  const submitCard = col => {
    const title = (drafts[col.id] || '').trim()
    if (!title) return
    addCard(board.id, col.id, title)
    setDrafts({ ...drafts, [col.id]: '' })
    refresh()
  }
  const patchCard = (id, patch) => { updateCard(board.id, id, patch); refresh() }
  const dropOn = colId => {
    if (dragId) { moveCard(board.id, dragId, colId); refresh() }
    setDragId(null); setOverCol(null)
  }
  const removeColumn = col => {
    if (board.columns.length <= 1) return
    const target = board.columns.find(c => c.id !== col.id).id
    edit(b => ({
      ...b,
      columns: b.columns.filter(c => c.id !== col.id),
      cards: b.cards.map(c => (c.columnId === col.id ? { ...c, columnId: target } : c)),
    }))
  }
  const renameColumn = (col, name) => edit(b => ({ ...b, columns: b.columns.map(c => (c.id === col.id ? { ...c, name } : c)) }))
  const setChecklist = (card, list) => patchCard(card.id, { checklist: list })

  return (
    <div className="fade-in">
      <div className="page-header"><h1>🗂️ Quadros</h1></div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        {boards.map(b => (
          <button key={b.id} className={b.id === board?.id ? 'btn btn-primary' : 'btn btn-secondary'}
            onClick={() => { setActiveId(b.id); setOpenId(null) }}>{b.name}</button>
        ))}
        <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>{boards.length ? 'Novo:' : 'Cria o primeiro quadro:'}</span>
        {Object.entries(BOARD_TEMPLATES).map(([k, t]) => (
          <button key={k} className="btn btn-ghost" onClick={() => newBoard(k)}><Plus size={13} /> {t.name}</button>
        ))}
      </div>

      {board && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <input className="form-input" style={{ maxWidth: 280 }} value={board.name}
              onChange={e => edit(b => ({ ...b, name: e.target.value }))} />
            <button className="btn btn-ghost" title="Apagar quadro"
              onClick={() => { if (window.confirm('Apagar o quadro "' + board.name + '" e todos os cartões?')) { removeBoard(board.id); refresh(); setActiveId(null); setOpenId(null) } }}>
              <Trash2 size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(' + board.columns.length + ', minmax(220px, 1fr))', gap: 12, overflowX: 'auto', alignItems: 'start', paddingBottom: 8 }}>
            {board.columns.map(col => {
              const cards = board.cards.filter(c => c.columnId === col.id)
              return (
                <div key={col.id}
                  onDragOver={e => { e.preventDefault(); setOverCol(col.id) }}
                  onDragLeave={() => setOverCol(null)}
                  onDrop={() => dropOn(col.id)}
                  style={{ background: overCol === col.id ? 'var(--rose-50)' : 'var(--gray-50)', border: '1px solid var(--gray-100)', borderRadius: 'var(--r)', padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 120 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input value={col.name} onChange={e => renameColumn(col, e.target.value)}
                      style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', fontFamily: 'inherit', fontWeight: 800, fontSize: 'var(--t-body)', color: 'var(--gray-700)' }} />
                    <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>{cards.length}</span>
                    {board.columns.length > 1 && (
                      <button className="btn btn-ghost" title="Apagar coluna (os cartões passam para outra)" onClick={() => removeColumn(col)}><X size={12} /></button>
                    )}
                  </div>

                  {cards.map(c => {
                    const area = subjects.find(s => s.key === c.areaKey)
                    const done = (c.checklist || []).filter(i => i.done).length
                    const total = (c.checklist || []).length
                    const late = c.date && new Date(c.date + 'T12:00:00') < today
                    return (
                      <div key={c.id} draggable
                        onDragStart={() => setDragId(c.id)}
                        onDragEnd={() => { setDragId(null); setOverCol(null) }}
                        onClick={() => setOpenId(openId === c.id ? null : c.id)}
                        style={{ background: 'var(--white)', border: '1.5px solid ' + (openId === c.id ? 'var(--rose-300)' : 'var(--gray-100)'), borderRadius: 'var(--r)', padding: '8px 10px', cursor: 'grab', opacity: dragId === c.id ? 0.4 : 1 }}>
                        <p style={{ margin: 0, fontWeight: 600, fontSize: 'var(--t-body)' }}>{c.title}</p>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4, fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>
                          {area && <span>{area.emoji} {area.name}</span>}
                          {c.date && <span style={{ color: late ? '#dc2626' : undefined }}>📅 {new Date(c.date + 'T12:00:00').toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}</span>}
                          {total > 0 && <span>☑ {done}/{total}</span>}
                        </div>
                      </div>
                    )
                  })}

                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="form-input" placeholder="Novo cartão…" value={drafts[col.id] || ''}
                      onChange={e => setDrafts({ ...drafts, [col.id]: e.target.value })}
                      onKeyDown={e => { if (e.key === 'Enter') submitCard(col) }} />
                    <button className="btn btn-secondary" onClick={() => submitCard(col)}><Plus size={13} /></button>
                  </div>
                </div>
              )
            })}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 10, maxWidth: 360 }}>
            <input className="form-input" placeholder="Nova coluna…" value={newCol} onChange={e => setNewCol(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && newCol.trim()) { addColumn(board.id, newCol.trim()); setNewCol(''); refresh() } }} />
            <button className="btn btn-secondary" onClick={() => { if (newCol.trim()) { addColumn(board.id, newCol.trim()); setNewCol(''); refresh() } }}><Plus size={13} /></button>
          </div>

          {openCard && (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="card-header">
                <span className="card-title">Cartão</span>
                <button className="btn btn-ghost" onClick={() => setOpenId(null)}><X size={14} /></button>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <input className="form-input" value={openCard.title} onChange={e => patchCard(openCard.id, { title: e.target.value })} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label className="form-label">Data (prazo ou follow-up)</label>
                    <input className="form-input" type="date" value={openCard.date || ''} onChange={e => patchCard(openCard.id, { date: e.target.value })} />
                  </div>
                  <div>
                    <label className="form-label">Área</label>
                    <select className="form-input" value={openCard.areaKey || ''} onChange={e => patchCard(openCard.id, { areaKey: e.target.value })}>
                      <option value="">Nenhuma</option>
                      {subjects.filter(s => !s.closed).map(s => <option key={s.key} value={s.key}>{s.emoji} {s.name}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="form-label">Checklist</label>
                  {(openCard.checklist || []).map((it, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <input type="checkbox" checked={!!it.done}
                        onChange={e => setChecklist(openCard, openCard.checklist.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)))} />
                      <input className="form-input" style={{ flex: 1 }} value={it.text}
                        onChange={e => setChecklist(openCard, openCard.checklist.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                      <button className="btn btn-ghost" onClick={() => setChecklist(openCard, openCard.checklist.filter((_, j) => j !== i))}><X size={12} /></button>
                    </div>
                  ))}
                  <input className="form-input" placeholder="Novo item (ex: CV, carta, certificados)…" value={newItem}
                    onChange={e => setNewItem(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && newItem.trim()) { setChecklist(openCard, [...(openCard.checklist || []), { text: newItem.trim(), done: false }]); setNewItem('') } }} />
                </div>
                <div>
                  <label className="form-label">Notas</label>
                  <textarea className="form-input" rows={3} value={openCard.notes || ''} onChange={e => patchCard(openCard.id, { notes: e.target.value })} />
                </div>
                <div>
                  <button className="btn btn-ghost" onClick={() => { removeCard(board.id, openCard.id); setOpenId(null); refresh() }}><Trash2 size={13} /> Apagar cartão</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
