// Quadros: cartões com fases (candidaturas, conteúdo, contactos...).
// Guardado em localStorage na chave 'boards' (sincronizada e incluída no backup).
const KEY = 'boards'

export const BOARD_TEMPLATES = {
  application: { name: 'Candidaturas', columns: ['A preparar', 'Enviada', 'Entrevista', 'Resposta'] },
  content:     { name: 'Conteúdo',     columns: ['Ideia', 'Rascunho', 'Publicado'] },
  contacts:    { name: 'Contactos',    columns: ['Contactar', 'À espera', 'Follow-up', 'Feito'] },
  blank:       { name: 'Novo quadro',  columns: ['A fazer', 'Em curso', 'Feito'] },
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

export function loadBoards() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

export function saveBoards(boards) {
  localStorage.setItem(KEY, JSON.stringify(boards))
  return boards
}

export function createBoard(templateKey = 'blank', name) {
  const t = BOARD_TEMPLATES[templateKey] || BOARD_TEMPLATES.blank
  const board = {
    id: uid(),
    name: (name || t.name).trim(),
    columns: t.columns.map(n => ({ id: uid(), name: n })),
    cards: [],
  }
  saveBoards([...loadBoards(), board])
  return board
}

const mapBoard = (boards, id, fn) => boards.map(b => (b.id === id ? fn(b) : b))

export function addColumn(boardId, name) {
  return saveBoards(mapBoard(loadBoards(), boardId, b => ({ ...b, columns: [...b.columns, { id: uid(), name }] })))
}

export function addCard(boardId, columnId, title, extra = {}) {
  const card = { id: uid(), columnId, title, date: '', areaKey: '', checklist: [], notes: '', ...extra }
  saveBoards(mapBoard(loadBoards(), boardId, b => ({ ...b, cards: [...b.cards, card] })))
  return card
}

export function updateCard(boardId, cardId, patch) {
  return saveBoards(mapBoard(loadBoards(), boardId, b => ({
    ...b, cards: b.cards.map(c => (c.id === cardId ? { ...c, ...patch } : c)),
  })))
}

export function moveCard(boardId, cardId, columnId) {
  return updateCard(boardId, cardId, { columnId })
}

export function removeCard(boardId, cardId) {
  return saveBoards(mapBoard(loadBoards(), boardId, b => ({ ...b, cards: b.cards.filter(c => c.id !== cardId) })))
}

export function removeBoard(boardId) {
  return saveBoards(loadBoards().filter(b => b.id !== boardId))
}
