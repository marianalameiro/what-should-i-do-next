import { useState, useEffect } from 'react'
import { ArrowRight, LayoutGrid, Plus, Trash2, X } from 'lucide-react'
import { BOARD_TEMPLATES, loadBoards, saveBoards, createBoard, addCard, updateCard, moveCard, removeCard, removeBoard, addColumn } from '../utils/boards'

const readPending = () => { try { return JSON.parse(sessionStorage.getItem('boards-open') || 'null') } catch { return null } }

export default function BoardsPage({ settings }) {
  const [boards, setBoards] = useState(() => loadBoards())
  const [activeId, setActiveId] = useState(() => readPending()?.boardId || loadBoards()[0]?.id || null)
  const [dragId, setDragId] = useState(null)
  const [overCol, setOverCol] = useState(null)
  const [openId, setOpenId] = useState(() => readPending()?.cardId || null)
  const [drafts, setDrafts] = useState({})
  const [newCol, setNewCol] = useState('')
  const [newItem, setNewItem] = useState('')
  const [showTemplatePicker, setShowTemplatePicker] = useState(() => loadBoards().length === 0)
  const [addingCardCol, setAddingCardCol] = useState(null)
  const [addingColumn, setAddingColumn] = useState(false)
  const subjects = settings?.subjects || []

  const refresh = () => setBoards(loadBoards())
  useEffect(() => { try { sessionStorage.removeItem('boards-open') } catch {} }, [])
  useEffect(() => {
    window.addEventListener('cloud-sync-updated', refresh)
    return () => window.removeEventListener('cloud-sync-updated', refresh)
  }, [])

  const board = boards.find(b => b.id === activeId) || boards[0] || null
  const edit = fn => {
    if (!board) return
    saveBoards(loadBoards().map(b => (b.id === board.id ? fn(b) : b)))
    refresh()
  }
  const openCard = board?.cards.find(c => c.id === openId) || null
  const today = new Date(); today.setHours(0, 0, 0, 0)

  const newBoard = key => {
    const created = createBoard(key)
    refresh()
    setActiveId(created.id)
    setOpenId(null)
    setShowTemplatePicker(false)
  }
  const submitCard = col => {
    const title = (drafts[col.id] || '').trim()
    if (!title || !board) return
    addCard(board.id, col.id, title)
    setDrafts(current => ({ ...current, [col.id]: '' }))
    setAddingCardCol(null)
    refresh()
  }
  const submitColumn = () => {
    const name = newCol.trim()
    if (!name || !board) return
    addColumn(board.id, name)
    setNewCol('')
    setAddingColumn(false)
    refresh()
  }
  const patchCard = (id, patch) => { updateCard(board.id, id, patch); refresh() }
  const dropOn = colId => {
    if (dragId && board) { moveCard(board.id, dragId, colId); refresh() }
    setDragId(null); setOverCol(null)
  }
  const removeColumn = col => {
    if (!board || board.columns.length <= 1) return
    const target = board.columns.find(c => c.id !== col.id).id
    edit(b => ({
      ...b,
      columns: b.columns.filter(c => c.id !== col.id),
      cards: b.cards.map(c => (c.columnId === col.id ? { ...c, columnId: target } : c)),
    }))
  }
  const renameColumn = (col, name) => edit(b => ({ ...b, columns: b.columns.map(c => (c.id === col.id ? { ...c, name } : c)) }))
  const setChecklist = (card, list) => patchCard(card.id, { checklist: list })
  const deleteBoard = () => {
    if (!board || !window.confirm(`Apagar o quadro "${board.name}" e todos os cartões?`)) return
    removeBoard(board.id)
    const remaining = loadBoards()
    setBoards(remaining)
    setActiveId(remaining[0]?.id || null)
    setOpenId(null)
  }

  return (
    <div className="fade-in boards-page">
      <header className="boards-header">
        <div>
          <p className="boards-kicker">ORGANIZAÇÃO</p>
          <h1>Quadros</h1>
          <p className="boards-description">Transforma ideias e projetos em próximos passos visíveis.</p>
        </div>
        <button className="boards-create-button" onClick={() => setShowTemplatePicker(value => !value)}>
          <Plus size={15} /> Novo quadro
        </button>
      </header>

      {boards.length > 0 && (
        <nav className="boards-switcher" aria-label="Os teus quadros">
          {boards.map(item => (
            <button
              key={item.id}
              className={`board-tab${item.id === board?.id ? ' active' : ''}`}
              aria-pressed={item.id === board?.id}
              onClick={() => { setActiveId(item.id); setOpenId(null) }}
            >
              <span>{item.name}</span>
              <span className="board-tab-count">{item.cards.length}</span>
            </button>
          ))}
        </nav>
      )}

      {showTemplatePicker && (
        <section className="boards-template-panel" aria-label="Criar um quadro">
          <div className="boards-template-heading">
            <div>
              <p className="boards-kicker">COMEÇAR COM ESTRUTURA</p>
              <h2>Escolhe um ponto de partida</h2>
            </div>
            {boards.length > 0 && (
              <button className="boards-close-button" onClick={() => setShowTemplatePicker(false)} aria-label="Fechar modelos">
                <X size={16} />
              </button>
            )}
          </div>
          <div className="boards-template-grid">
            {Object.entries(BOARD_TEMPLATES).map(([key, template]) => (
              <button key={key} className="board-template" onClick={() => newBoard(key)}>
                <span className="board-template-icon"><LayoutGrid size={16} /></span>
                <span className="board-template-copy">
                  <strong>{template.name}</strong>
                  <small>{template.columns.join('  →  ')}</small>
                </span>
                <ArrowRight size={15} className="board-template-arrow" />
              </button>
            ))}
          </div>
        </section>
      )}

      {!board && !showTemplatePicker && (
        <section className="boards-empty">
          <span className="boards-empty-icon"><LayoutGrid size={22} /></span>
          <h2>Um espaço para pôr as ideias em movimento</h2>
          <p>Cria um quadro e organiza os teus projetos por etapas, sem perder de vista o próximo passo.</p>
          <button className="boards-create-button" onClick={() => setShowTemplatePicker(true)}>
            <Plus size={15} /> Escolher um modelo
          </button>
        </section>
      )}

      {board && (
        <>
          <section className="board-overview">
            <div>
              <input
                className="board-title-input"
                aria-label="Nome do quadro"
                value={board.name}
                onChange={event => edit(current => ({ ...current, name: event.target.value }))}
              />
              <p className="board-overview-meta">
                {board.cards.length} {board.cards.length === 1 ? 'cartão' : 'cartões'}
                <span aria-hidden="true">·</span>
                {board.columns.length} {board.columns.length === 1 ? 'etapa' : 'etapas'}
              </p>
            </div>
            <button className="board-delete-button" title="Apagar quadro" onClick={deleteBoard}>
              <Trash2 size={14} /> Apagar quadro
            </button>
          </section>

          <div
            className="board-columns"
            style={{ '--board-column-count': Math.max(board.columns.length, 1) }}
          >
            {board.columns.map((col, columnIndex) => {
              const cards = board.cards.filter(card => card.columnId === col.id)
              return (
                <section
                  key={col.id}
                  className={`board-column${overCol === col.id ? ' is-over' : ''}`}
                  onDragOver={event => { event.preventDefault(); setOverCol(col.id) }}
                  onDragLeave={() => setOverCol(null)}
                  onDrop={() => dropOn(col.id)}
                >
                  <header className="board-column-heading">
                    <span className="board-column-index">{String(columnIndex + 1).padStart(2, '0')}</span>
                    <input
                      className="board-column-title"
                      aria-label={`Nome da etapa ${columnIndex + 1}`}
                      value={col.name}
                      onChange={event => renameColumn(col, event.target.value)}
                    />
                    <span className="board-column-count">{cards.length}</span>
                    {board.columns.length > 1 && (
                      <button
                        className="board-column-remove"
                        title="Apagar etapa; os cartões passam para outra"
                        aria-label={`Apagar etapa ${col.name}`}
                        onClick={() => removeColumn(col)}
                      ><X size={14} /></button>
                    )}
                  </header>

                  <div className="board-card-list">
                    {cards.map(card => {
                      const area = subjects.find(subject => subject.key === card.areaKey)
                      const done = (card.checklist || []).filter(item => item.done).length
                      const total = (card.checklist || []).length
                      const late = card.date && new Date(card.date + 'T12:00:00') < today
                      return (
                        <article
                          key={card.id}
                          className={`board-task-card${openId === card.id ? ' selected' : ''}${dragId === card.id ? ' dragging' : ''}`}
                          draggable
                          onDragStart={() => setDragId(card.id)}
                          onDragEnd={() => { setDragId(null); setOverCol(null) }}
                          onClick={() => setOpenId(openId === card.id ? null : card.id)}
                        >
                          <p className="board-task-title">{card.title}</p>
                          {card.notes && <p className="board-task-note">{card.notes}</p>}
                          {(area || card.date || total > 0) && (
                            <div className="board-task-meta">
                              {area && <span>{area.emoji} {area.name}</span>}
                              {card.date && (
                                <span className={late ? 'overdue' : ''}>
                                  {late ? 'Atrasado · ' : 'Prazo · '}
                                  {new Date(card.date + 'T12:00:00').toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}
                                </span>
                              )}
                              {total > 0 && <span>{done}/{total} concluídos</span>}
                            </div>
                          )}
                        </article>
                      )
                    })}
                    {cards.length === 0 && <p className="board-column-empty">Sem cartões nesta etapa</p>}
                  </div>

                  {addingCardCol === col.id ? (
                    <form className="board-inline-form" onSubmit={event => { event.preventDefault(); submitCard(col) }}>
                      <input
                        autoFocus
                        className="form-input"
                        aria-label={`Novo cartão em ${col.name}`}
                        placeholder="O que vem a seguir?"
                        value={drafts[col.id] || ''}
                        onChange={event => setDrafts(current => ({ ...current, [col.id]: event.target.value }))}
                        onKeyDown={event => { if (event.key === 'Escape') setAddingCardCol(null) }}
                      />
                      <button className="board-form-submit" type="submit" aria-label="Adicionar cartão"><ArrowRight size={15} /></button>
                      <button className="board-form-cancel" type="button" onClick={() => setAddingCardCol(null)} aria-label="Cancelar"><X size={14} /></button>
                    </form>
                  ) : (
                    <button className="board-add-card" onClick={() => setAddingCardCol(col.id)}>
                      <Plus size={14} /> Adicionar cartão
                    </button>
                  )}
                </section>
              )
            })}

            {addingColumn ? (
              <form className="board-new-column" onSubmit={event => { event.preventDefault(); submitColumn() }}>
                <label htmlFor="board-new-column">Nova etapa</label>
                <input
                  autoFocus
                  id="board-new-column"
                  className="form-input"
                  placeholder="Nome da etapa"
                  value={newCol}
                  onChange={event => setNewCol(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Escape') setAddingColumn(false) }}
                />
                <div>
                  <button className="board-form-submit-text" type="submit">Adicionar etapa</button>
                  <button className="board-form-cancel-text" type="button" onClick={() => setAddingColumn(false)}>Cancelar</button>
                </div>
              </form>
            ) : (
              <button className="board-add-column" onClick={() => setAddingColumn(true)}>
                <Plus size={15} /> Adicionar etapa
              </button>
            )}
          </div>

          {openCard && (
            <section className="card board-card-detail">
              <div className="card-header">
                <div>
                  <p className="boards-kicker">DETALHES</p>
                  <span className="card-title">Cartão</span>
                </div>
                <button className="btn btn-ghost" onClick={() => setOpenId(null)} aria-label="Fechar detalhes"><X size={14} /></button>
              </div>
              <div className="card-body board-card-detail-body">
                <input className="form-input board-detail-title" aria-label="Título do cartão" value={openCard.title}
                  onChange={event => patchCard(openCard.id, { title: event.target.value })} />
                <div className="board-detail-fields">
                  <div>
                    <label className="form-label">Data (prazo ou follow-up)</label>
                    <input className="form-input" type="date" value={openCard.date || ''}
                      onChange={event => patchCard(openCard.id, { date: event.target.value })} />
                  </div>
                  <div>
                    <label className="form-label">Área</label>
                    <select className="form-input" value={openCard.areaKey || ''} onChange={event => patchCard(openCard.id, { areaKey: event.target.value })}>
                      <option value="">Nenhuma</option>
                      {subjects.filter(subject => !subject.closed).map(subject => (
                        <option key={subject.key} value={subject.key}>{subject.emoji} {subject.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="board-detail-checklist">
                  <label className="form-label">Checklist</label>
                  {(openCard.checklist || []).map((item, index) => (
                    <div key={index} className="board-checklist-row">
                      <input type="checkbox" checked={!!item.done}
                        onChange={event => setChecklist(openCard, openCard.checklist.map((current, currentIndex) =>
                          currentIndex === index ? { ...current, done: event.target.checked } : current
                        ))} />
                      <input className="form-input" aria-label={`Item ${index + 1}`} value={item.text}
                        onChange={event => setChecklist(openCard, openCard.checklist.map((current, currentIndex) =>
                          currentIndex === index ? { ...current, text: event.target.value } : current
                        ))} />
                      <button className="btn btn-ghost" onClick={() => setChecklist(openCard, openCard.checklist.filter((_, currentIndex) => currentIndex !== index))}
                        aria-label={`Remover item ${index + 1}`}><X size={12} /></button>
                    </div>
                  ))}
                  <input className="form-input" aria-label="Novo item de checklist" placeholder="Adicionar um passo ao checklist…"
                    value={newItem}
                    onChange={event => setNewItem(event.target.value)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' && newItem.trim()) {
                        setChecklist(openCard, [...(openCard.checklist || []), { text: newItem.trim(), done: false }])
                        setNewItem('')
                      }
                    }} />
                </div>
                <div>
                  <label className="form-label">Notas</label>
                  <textarea className="form-input" rows={3} value={openCard.notes || ''}
                    onChange={event => patchCard(openCard.id, { notes: event.target.value })} />
                </div>
                <div className="board-detail-actions">
                  <button className="board-delete-button" onClick={() => { removeCard(board.id, openCard.id); setOpenId(null); refresh() }}>
                    <Trash2 size={13} /> Apagar cartão
                  </button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
