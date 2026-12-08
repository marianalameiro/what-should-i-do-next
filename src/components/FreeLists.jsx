import { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'

function readProjects() {
  try {
    const saved = JSON.parse(localStorage.getItem('projects-v2') || '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function getItems(project) {
  return (Array.isArray(project?.items) ? project.items : []).flatMap((item, index) => {
    if (typeof item === 'string') return [{ id: `${project.id}-${index}`, text: item, done: false }]
    return item && typeof item === 'object' ? [item] : []
  })
}

function updateProjectItems(projects, projectId, transform) {
  return projects.map(project => {
    if (project?.id !== projectId) return project
    return { ...project, items: transform(getItems(project)) }
  })
}

export default function FreeLists() {
  const [projects, setProjects] = useState(readProjects)
  const [newListName, setNewListName] = useState('')
  const [newItems, setNewItems] = useState({})

  const saveProjects = updated => {
    setProjects(updated)
    localStorage.setItem('projects-v2', JSON.stringify(updated))
  }

  const addList = () => {
    const name = newListName.trim()
    if (!name) return
    saveProjects([{ id: `list-${Date.now()}`, name, items: [], milestones: [], kind: 'free-list' }, ...projects])
    setNewListName('')
  }

  const addItem = projectId => {
    const text = (newItems[projectId] || '').trim()
    if (!text) return
    saveProjects(updateProjectItems(projects, projectId, items => [
      ...items,
      { id: `item-${Date.now()}`, text, done: false },
    ]))
    setNewItems(previous => ({ ...previous, [projectId]: '' }))
  }

  const lists = projects.filter(project => project && typeof project === 'object' && project.kind === 'free-list')

  return (
    <section className="card" style={{ marginTop: 24 }}>
      <div className="card-header"><span className="card-title">Listas livres</span></div>
      <div className="card-body">
        <p style={{ color: 'var(--gray-500)', fontSize: 'var(--t-caption)', margin: '0 0 14px' }}>
          Guarda ideias ou objetivos sem data — não entram nas tarefas de hoje.
        </p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          <input className="form-input" value={newListName} onChange={event => setNewListName(event.target.value)}
            placeholder="Nome da lista" onKeyDown={event => event.key === 'Enter' && addList()} />
          <button className="btn btn-primary" onClick={addList} disabled={!newListName.trim()}><Plus size={14} /> Criar lista</button>
        </div>
        {lists.map(project => {
          const items = getItems(project)
          return (
            <div key={project.id} style={{ border: '1px solid var(--gray-100)', borderRadius: 'var(--r)', padding: 14, marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <strong style={{ flex: 1, color: 'var(--gray-800)', fontSize: 'var(--t-body)' }}>{project.name}</strong>
                <button className="btn btn-ghost" aria-label={`Apagar lista ${project.name}`}
                  onClick={() => {
                    if (window.confirm(`Apagar a lista “${project.name}”?`)) {
                      saveProjects(projects.filter(item => item.id !== project.id))
                    }
                  }}><Trash2 size={14} /></button>
              </div>
              {items.map(item => (
                <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--gray-50)' }}>
                  <input type="checkbox" checked={!!item.done} aria-label={`Concluir ${item.text}`}
                    onChange={event => saveProjects(updateProjectItems(projects, project.id, all => all.map(entry => entry.id === item.id ? { ...entry, done: event.target.checked } : entry)))} />
                  <span style={{ flex: 1, color: item.done ? 'var(--gray-400)' : 'var(--gray-700)', textDecoration: item.done ? 'line-through' : 'none', fontSize: 'var(--t-body)' }}>{item.text}</span>
                  <button className="btn btn-ghost" aria-label={`Remover ${item.text}`}
                    onClick={() => saveProjects(updateProjectItems(projects, project.id, all => all.filter(entry => entry.id !== item.id)))}><X size={14} /></button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <input className="form-input" value={newItems[project.id] || ''}
                  onChange={event => setNewItems(previous => ({ ...previous, [project.id]: event.target.value }))}
                  placeholder="Adicionar um item" onKeyDown={event => event.key === 'Enter' && addItem(project.id)} />
                <button className="btn btn-secondary" onClick={() => addItem(project.id)} disabled={!(newItems[project.id] || '').trim()}><Plus size={14} /></button>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
