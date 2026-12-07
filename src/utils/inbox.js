// Caixa de entrada: capturas rápidas para arrumar depois (tarefa de Hoje, cartão de um quadro ou apagar).
// Guardada em localStorage na chave 'inbox' (sincronizada e incluída no backup).
const KEY = 'inbox'

export function loadInbox() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

function saveInbox(items) {
  localStorage.setItem(KEY, JSON.stringify(items))
  window.dispatchEvent(new CustomEvent('inbox-updated'))
  return items
}

export function addToInbox(text) {
  const t = String(text || '').trim()
  if (!t) return null
  const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: t, createdAt: new Date().toISOString() }
  saveInbox([item, ...loadInbox()])
  return item
}

export function removeFromInbox(id) {
  return saveInbox(loadInbox().filter(i => i.id !== id))
}
