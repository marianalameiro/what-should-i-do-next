import PendingReviews from './PendingReviews'
import { useState, useEffect, useRef } from 'react'
import { getTasksForDay, getSubjectsMap } from '../data/schedule'
import { Check, Plus, X, Settings2 } from 'lucide-react'
import { QUADRANTS, ENERGY_LEVELS, PERIODS } from '../constants'
import { useToast, ToastContainer } from './Toast'

function getCurrentPeriod() {
  const h = new Date().getHours()
  if (h < 13) return 'morning'
  if (h < 19) return 'afternoon'
  return 'evening'
}

const DEFAULT_RULES = [
  { match: ['sheet-weekend', 'ficha', 'teste', 'exame', 'avaliação', 'entrega', 'prazo'],                       quadrant: 'Q1' },
  { match: ['transcribe', 'transcrever', 'transcrição', 'cornell', 'resumo', 'apontamentos', 'síntese'],        quadrant: 'Q2' },
  { match: ['flashcards', 'cartões', 'biblio', 'bibliografia', 'modelo', 'exercícios', 'pratica', 'prática'],   quadrant: 'Q2' },
  { match: ['review', 'revisão', 'revisar', 'rever', 'reli', 'reler'],                                         quadrant: 'Q3' },
  { match: ['extra', 'opcional', 'leitura extra', 'complementar'],                                             quadrant: 'Q4' },
]

function autoClassify(taskId, taskLabel) {
  const combined = (taskId + ' ' + taskLabel).toLowerCase()
  for (const rule of DEFAULT_RULES) {
    if (rule.match.some(k => combined.includes(k))) return rule.quadrant
  }
  return 'Q2'
}

function loadMatrix()  { try { return JSON.parse(localStorage.getItem('eisenhower-overrides')) || {} } catch { return {} } }
function saveMatrix(m) { localStorage.setItem('eisenhower-overrides', JSON.stringify(m)) }
function loadEnergy()  { try { return JSON.parse(localStorage.getItem('energy-levels')) || {} } catch { return {} } }
function saveEnergy(e) { localStorage.setItem('energy-levels', JSON.stringify(e)) }

function loadDone(date) {
  try { return JSON.parse(localStorage.getItem(`tasks-${date.toDateString()}`)) || {} }
  catch { return {} }
}

function loadExtra() {
  try { return JSON.parse(localStorage.getItem('extra-tasks')) || [] }
  catch { return [] }
}

function saveExtra(tasks) {
  localStorage.setItem('extra-tasks', JSON.stringify(tasks))
}

function loadTaskTags() {
  try {
    const value = JSON.parse(localStorage.getItem('task-tags') || '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value).filter(([, tags]) =>
      Array.isArray(tags) && tags.every(tag => typeof tag === 'string')
    ))
  } catch {
    return {}
  }
}

function saveTaskTags(tags) {
  localStorage.setItem('task-tags', JSON.stringify(tags))
}

function TaskTagEditor({ taskId, tags, activeTag, onFilter, onSave, style }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const save = () => {
    const seen = new Set()
    const next = draft.split(',').map(tag => tag.trim()).filter(tag => {
      const key = tag.toLocaleLowerCase()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    onSave(taskId, next)
    setEditing(false)
  }

  return (
    <div draggable={false} onDragStart={event => event.stopPropagation()} onClick={event => event.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', minWidth: 0, ...style }}>
      {tags.map(tag => (
        <button key={tag} type="button" aria-pressed={activeTag === tag}
          onClick={() => onFilter(tag)} title={`Filtrar por ${tag}`}
          style={{ border: `1px solid ${activeTag === tag ? 'var(--accent-400)' : 'var(--gray-200)'}`, borderRadius: 999, padding: '2px 8px', background: activeTag === tag ? 'var(--accent-50)' : 'var(--white)', color: 'var(--gray-600)', font: 'inherit', fontSize: 'var(--t-caption)', lineHeight: 1.4, cursor: 'pointer' }}>
          {tag}
        </button>
      ))}
      {editing ? (
        <form onSubmit={event => { event.preventDefault(); save() }} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input autoFocus aria-label="Etiquetas separadas por vírgulas" value={draft} onChange={event => setDraft(event.target.value)}
            onKeyDown={event => { if (event.key === 'Escape') setEditing(false) }}
            placeholder="Revisão, Exame"
            style={{ width: 150, maxWidth: '45vw', border: '1px solid var(--gray-200)', borderRadius: 6, padding: '3px 7px', font: 'inherit', fontSize: 'var(--t-caption)', color: 'var(--gray-700)', background: 'var(--white)', outline: 'none' }} />
          <button type="submit" title="Guardar etiquetas" style={{ border: 'none', background: 'none', color: 'var(--accent-500)', font: 'inherit', fontWeight: 700, cursor: 'pointer' }}>Guardar</button>
          <button type="button" onClick={() => setEditing(false)} title="Cancelar" style={{ border: 'none', background: 'none', color: 'var(--gray-400)', font: 'inherit', cursor: 'pointer' }}>Cancelar</button>
        </form>
      ) : (
        <button type="button" onClick={() => { setDraft(tags.join(', ')); setEditing(true) }}
          title={tags.length ? 'Editar etiquetas' : 'Adicionar etiquetas'}
          style={{ border: '1px dashed var(--gray-300)', borderRadius: 999, padding: '2px 8px', background: 'transparent', color: 'var(--gray-500)', font: 'inherit', fontSize: 'var(--t-caption)', lineHeight: 1.4, cursor: 'pointer' }}>
          + Etiqueta
        </button>
      )}
    </div>
  )
}

export default function DailyView({ settings }) {
  const SUBJECTS = getSubjectsMap()
  const [today] = useState(() => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    return date
  })
  const selectedDate = today
  const [done, setDone]                 = useState(() => loadDone(today))
  const [extraTasks, setExtraTasks]     = useState(loadExtra)
  const [newTask, setNewTask]           = useState('')
  const [newTaskEmoji, setNewTaskEmoji] = useState('')
  const [newTaskQuadrant, setNewTaskQuadrant] = useState('Q1')
  const [showUrgency, setShowUrgency] = useState(false)
  const [showExtraOptions, setShowExtraOptions] = useState(false)
  const [newTaskMins, setNewTaskMins]   = useState('')
  const [newTaskRecurrence, setNewTaskRecurrence] = useState('none')
  const [taskFilter, setTaskFilter]     = useState('all') // 'all'|'Q1'|'Q2'|'Q3'|'Q4'
  const [dragIdx, setDragIdx]           = useState(null)
  const [matrixOverrides, setOverrides] = useState(loadMatrix)
  const [showMatrix, setShowMatrix]     = useState(() => { try { return JSON.parse(localStorage.getItem('show-matrix')) ?? false } catch { return false } })
  const [addedTask, setAddedTask]       = useState('')
  const [editingId, setEditingId]       = useState(null)
  const [taskTags, setTaskTags]         = useState(loadTaskTags)
  const [activeTaskTag, setActiveTaskTag] = useState('')
  const [energyLevels, setEnergyLevels] = useState(loadEnergy)
  const [activePeriod, setActivePeriod] = useState(getCurrentPeriod)
  const [widgetSyncVersion, setWidgetSyncVersion] = useState(0)
  const { toasts, toast, dismiss } = useToast()

  const dateStr   = selectedDate.toDateString()
  const isoDateStr = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth()+1).padStart(2,'0')}-${String(selectedDate.getDate()).padStart(2,'0')}`
  const schedule  = getTasksForDay(selectedDate.getDay())

  // Labels de tarefas já com bloco no horário deste dia
  const scheduledLabels = (() => {
    try {
      const blocks = JSON.parse(localStorage.getItem(`schedule-blocks-${isoDateStr}`)) || []
      return new Set(blocks.map(b => b.title).filter(Boolean))
    } catch { return new Set() }
  })()
  const isWeekend = selectedDate.getDay() === 0 || selectedDate.getDay() === 6
  const energyKey     = `${dateStr}-${activePeriod}`
  const currentEnergy = ENERGY_LEVELS.find(e => e.id === energyLevels[energyKey]) || null

  useEffect(() => {
    const loaded = loadDone(selectedDate)
    const scheduleIds = new Set(
      getTasksForDay(selectedDate.getDay()).flatMap(g => g.tasks.map(t => t.id))
    )
    const sanitized = Object.fromEntries(
      Object.entries(loaded).filter(([id]) => id.startsWith('extra-') || scheduleIds.has(id))
    )
    setDone(sanitized)
  }, [dateStr])

  // Aplica tarefas marcadas como feitas na widget — reage ao evento de storage disparado pelo App.jsx
  useEffect(() => {
    const todayStr = new Date().toDateString()
    const handler = (e) => {
      if (e.key !== `tasks-${todayStr}`) return
      if (dateStr !== todayStr) return // a utilizadora está a ver outro dia
      try {
        const nextDone = JSON.parse(e.newValue || '{}')
        console.log('[DailyView] Storage event recebido da widget/app:', {
          key: e.key,
          doneCount: Object.values(nextDone).filter(Boolean).length,
        })
        setDone(nextDone)
        setWidgetSyncVersion(v => v + 1)
      } catch {}
    }
    const widgetSyncHandler = (e) => {
      const key = e.detail?.key
      if (key !== `tasks-${todayStr}`) return
      if (dateStr !== todayStr) return
      const nextDone = loadDone(new Date())
      console.log('[DailyView] Evento interno de sync recebido:', {
        key,
        doneCount: Object.values(nextDone).filter(Boolean).length,
      })
      setDone(nextDone)
      setWidgetSyncVersion(v => v + 1)
    }
    console.log('[DailyView] Listeners de sync registados para:', todayStr)
    window.addEventListener('storage', handler)
    window.addEventListener('wsidnext-tasks-updated', widgetSyncHandler)
    return () => {
      window.removeEventListener('storage', handler)
      window.removeEventListener('wsidnext-tasks-updated', widgetSyncHandler)
    }
  }, [dateStr])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { localStorage.setItem(`tasks-${dateStr}`, JSON.stringify(done)) }, [done])
  useEffect(() => { saveExtra(extraTasks) }, [extraTasks])
  useEffect(() => { saveTaskTags(taskTags) }, [taskTags])
  useEffect(() => {
    const refresh = event => {
      if (event.detail?.key === 'task-tags') setTaskTags(loadTaskTags())
    }
    window.addEventListener('cloud-sync-updated', refresh)
    return () => window.removeEventListener('cloud-sync-updated', refresh)
  }, [])
  useEffect(() => { saveMatrix(matrixOverrides) }, [matrixOverrides])
  useEffect(() => { saveEnergy(energyLevels) }, [energyLevels])
  useEffect(() => { localStorage.setItem('show-matrix', JSON.stringify(showMatrix)) }, [showMatrix])

  // Roll-over automático: tarefas extra por terminar de dias anteriores passam para hoje.
  // Mantêm o mesmo id, por isso conservam o quadrante (eisenhower-overrides é por id).
  useEffect(() => {
    const now = new Date()
    const todayStr = now.toDateString()
    const todayMid = new Date(todayStr).getTime()
    const effDate = (t) => {
      if (t.createdDate) return t.createdDate
      try { const ts = parseInt(t.id.replace('extra-', ''), 10); if (!isNaN(ts) && ts > 1e12) return new Date(ts).toDateString() } catch {}
      return null
    }
    const doneCache = {} // mapa de "done" por dia, para não reparsear o mesmo dia várias vezes
    const doneFor = (eff) => (doneCache[eff] ??= loadDone(new Date(eff)))
    let changed = false
    const rolled = loadExtra().map(t => {
      if (t.recurrence) return t                            // recorrentes seguem a sua regra
      const eff = effDate(t)
      if (!eff) return t                                    // sem data → aparece sempre
      if (new Date(eff).getTime() >= todayMid) return t     // hoje ou futuro
      if (doneFor(eff)[t.id]) return t                      // já concluída nesse dia
      changed = true
      return { ...t, createdDate: todayStr, createdDow: now.getDay() }
    })
    if (changed) { saveExtra(rolled); setExtraTasks(rolled) }
  }, [])

  // Exporta as tarefas de hoje + próximo exame para o widget do desktop (Übersicht)
  useEffect(() => {
    if (!window.electronAPI?.exportWidgetData) return
    const todayDate = new Date(); todayDate.setHours(0, 0, 0, 0)
    const todayDone = loadDone(todayDate)
    const subjectsMap = getSubjectsMap()
    const taskGroups = getTasksForDay(todayDate.getDay())
    const todayDow = todayDate.getDay()
    const allTasks = [
      ...taskGroups.flatMap(g => g.tasks.map(t => ({
        id: t.id, label: t.label, subjectKey: g.subjectKey,
        subjectName: subjectsMap[g.subjectKey]?.name || g.subjectKey,
        subjectColor: subjectsMap[g.subjectKey]?.color || '#e5e7eb',
        subjectEmoji: subjectsMap[g.subjectKey]?.emoji || '📚',
        done: !!todayDone[t.id], isExtra: false,
      }))),
      ...extraTasks
        .filter(t => !t.recurrence || t.recurrence === 'daily' || (t.recurrence === 'weekly' && t.createdDow === todayDow))
        .map(t => ({
          id: t.id, label: t.label, subjectKey: null,
          subjectName: 'Extra', subjectColor: '#e5e7eb', subjectEmoji: '📌',
          done: !!todayDone[t.id], isExtra: true,
        })),
    ]
    // Próximos exames (sem nota final, ordenados por data)
    const todayISO = `${todayDate.getFullYear()}-${String(todayDate.getMonth()+1).padStart(2,'0')}-${String(todayDate.getDate()).padStart(2,'0')}`
    const allRawExams = (() => { try { return JSON.parse(localStorage.getItem('exams')) || [] } catch { return [] } })()
    const settings = (() => { try { return JSON.parse(localStorage.getItem('user-settings')) || {} } catch { return {} } })()
    const subjectsByName = Object.fromEntries((settings.subjects || []).map(s => [s.name, s]))
    const closedNames = new Set((settings.subjects || []).filter(s => s.closed).map(s => s.name))
    const rawExams = allRawExams.filter(e => !closedNames.has(e.subject))
    const upcomingExams = rawExams
      .filter(e => e.date >= todayISO && e.actualGrade == null)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 3)
      .map(e => {
        const sub = subjectsByName[e.subject] || {}
        const days = Math.round((new Date(e.date + 'T12:00:00') - todayDate) / 86400000)
        return {
          subject: e.subject,
          type: e.type || 'Exame',
          date: e.date,
          days,
          color: sub.color || '#e5e7eb',
          emoji: sub.emoji || '📝',
        }
      })
    const sessions = (() => { try { return JSON.parse(localStorage.getItem('study-sessions')) || [] } catch { return [] } })()
    const todayHours = parseFloat(sessions
      .filter(s => s.date === todayDate.toDateString())
      .reduce((sum, s) => sum + (parseFloat(s.hours) || 0), 0)
      .toFixed(1))
    console.log('[DailyView] Export da pagina Hoje para widget:', {
      date: todayDate.toDateString(),
      totalCount: allTasks.length,
      doneCount: allTasks.filter(t => t.done).length,
    })
    window.electronAPI.exportWidgetData({
      date: todayDate.toDateString(),
      tasks: allTasks,
      doneCount: allTasks.filter(t => t.done).length,
      totalCount: allTasks.length,
      upcomingExams,
      todayHours,
    }).catch(() => {})
  }, [done, extraTasks])

  // Regular tasks: mark as done for this day only
  const check = (id) => setDone(prev => ({ ...prev, [id]: true }))

  // Extra tasks: remove globally (disappears from all days)
  const removeExtra = (id) => {
    let removedTask = null
    let removedOverride = null
    setExtraTasks(prev => {
      removedTask = prev.find(t => t.id === id)
      const updated = prev.filter(t => t.id !== id)
      saveExtra(updated)
      return updated
    })
    setOverrides(prev => { removedOverride = prev[id]; const n = { ...prev }; delete n[id]; return n })
    toast({
      message: 'Tarefa eliminada',
      onUndo: () => {
        if (!removedTask) return
        setExtraTasks(prev => {
          const updated = [...prev, removedTask]
          saveExtra(updated)
          return updated
        })
        if (removedOverride) setOverrides(prev => ({ ...prev, [id]: removedOverride }))
      },
    })
  }

  const addExtra = () => {
    if (!newTask.trim()) return
    const label = newTask.trim()
    const id = `extra-${Date.now()}`
    const task = {
      id, label, isExtra: true,
      emoji: newTaskEmoji.trim() || null,
      mins: newTaskMins ? parseInt(newTaskMins, 10) : null,
      recurrence: newTaskRecurrence !== 'none' ? newTaskRecurrence : null,
      createdDow: selectedDate.getDay(),
      createdDate: selectedDate.toDateString(),
    }
    const updated = [...extraTasks, task]
    setExtraTasks(updated)
    saveExtra(updated)
    setOverrides(prev => ({ ...prev, [id]: newTaskQuadrant }))
    setNewTask('')
    setNewTaskEmoji('')
    setNewTaskMins('')
    setNewTaskRecurrence('none')
    setAddedTask(label)
    setTimeout(() => setAddedTask(''), 2000)
  }

  const snoozeTask = (task) => {
    const tomorrow = new Date(selectedDate)
    tomorrow.setDate(tomorrow.getDate() + 1)
    if (task.isExtra) {
      if (task.recurrence) {
        // Recurring extra: mark today done + add a one-time copy for tomorrow
        // (preserves the original recurring task unchanged)
        setDone(prev => ({ ...prev, [task.id]: true }))
        const id = `extra-${Date.now()}-snoozed`
        const newT = { ...task, id, recurrence: null, createdDate: tomorrow.toDateString(), createdDow: tomorrow.getDay() }
        setExtraTasks(prev => { const u = [...prev, newT]; saveExtra(u); return u })
      } else {
        // Non-recurring: just move to tomorrow
        const newT = { ...task, id: `extra-${Date.now()}-snoozed`, createdDate: tomorrow.toDateString(), createdDow: tomorrow.getDay() }
        setExtraTasks(prev => { const u = [...prev.filter(t => t.id !== task.id), newT]; saveExtra(u); return u })
      }
    } else {
      // Scheduled tasks: mark done today + add as extra so it shows tomorrow
      snoozedIds.current.add(task.id)
      check(task.id)
      const id = `extra-${Date.now()}-snoozed`
      const emoji = task.subjectKey ? SUBJECTS[task.subjectKey]?.emoji || null : null
      const newT = { id, label: task.label, emoji, isExtra: true, createdDate: tomorrow.toDateString(), createdDow: tomorrow.getDay() }
      setExtraTasks(prev => { const u = [...prev, newT]; saveExtra(u); return u })
    }
  }

  const dragThrottleRef = useRef(0)
  const onExtraDragStart = (i) => setDragIdx(i)
  const onExtraDragOver = (e, i) => {
    e.preventDefault()
    const now = Date.now()
    if (now - dragThrottleRef.current < 60) return
    dragThrottleRef.current = now
    if (dragIdx === null || dragIdx === i) return
    const updated = [...extraTasks]
    const [moved] = updated.splice(dragIdx, 1)
    updated.splice(i, 0, moved)
    setExtraTasks(updated)
    setDragIdx(i)
  }
  const onExtraDragEnd = () => setDragIdx(null)

  const setQuadrant = (taskId, quadrant) => {
    setOverrides(prev => ({ ...prev, [taskId]: quadrant }))
    setEditingId(null)
  }

  const setEnergy = (periodKey, energyId) => {
    setEnergyLevels(prev => {
      if (prev[periodKey] === energyId) { const next = { ...prev }; delete next[periodKey]; return next }
      return { ...prev, [periodKey]: energyId }
    })
  }

  const getQuadrant = (taskId, taskLabel) => matrixOverrides[taskId] || autoClassify(taskId, taskLabel)

  const [hiddenIds, setHiddenIds] = useState(() => { try { return JSON.parse(localStorage.getItem(`hidden-tasks-${dateStr}`)) || [] } catch { return [] } })
  useEffect(() => { try { setHiddenIds(JSON.parse(localStorage.getItem(`hidden-tasks-${dateStr}`)) || []) } catch { setHiddenIds([]) } }, [dateStr])
  const saveHidden = (list) => { setHiddenIds(list); localStorage.setItem(`hidden-tasks-${dateStr}`, JSON.stringify(list)) }
  // Tarefas do horário fixo: o X esconde-as só neste dia (e tira-as do contador)
  const hideScheduled = (task) => {
    const prev = hiddenIds
    saveHidden([...prev.filter(id => id !== task.id), task.id])
    toast({ message: 'Tarefa eliminada', onUndo: () => saveHidden(prev) })
  }
  const allScheduledTasks = schedule.flatMap(g =>
    g.tasks.filter(t => !hiddenIds.includes(t.id)).map(t => ({ ...t, subjectKey: g.subjectKey, isExtra: false }))
  )
  // Infer creation date from ID timestamp for old tasks that predate the createdDate field
  const inferCreatedDate = (t) => {
    if (t.createdDate) return t.createdDate
    try {
      const ts = parseInt(t.id.replace('extra-', ''), 10)
      if (!isNaN(ts) && ts > 1e12) return new Date(ts).toDateString()
    } catch {}
    return null
  }
  // Filter extra tasks: non-recurring only show on their creation day; recurring follow their rule
  const visibleExtraTasks = extraTasks.filter(t => {
    if (t.recurrence === 'daily') return true
    if (t.recurrence === 'weekly') return selectedDate.getDay() === t.createdDow
    const eff = inferCreatedDate(t)
    return eff ? selectedDate.toDateString() === eff : true
  })
  const emojiToSubjectKey = Object.entries(SUBJECTS).reduce((acc, [key, s]) => {
    if (s.emoji) acc[s.emoji] = key
    return acc
  }, {})
  const resolvedExtraTasks = visibleExtraTasks.map(t => ({
    ...t,
    subjectKey: t.subjectKey || (t.emoji ? emojiToSubjectKey[t.emoji] : null) || null,
    isExtra: true,
  }))
  const subjectLinkedExtras = resolvedExtraTasks.filter(t => t.subjectKey)
  const trueExtraTasks      = resolvedExtraTasks.filter(t => !t.subjectKey)
  const allExtraTasks = resolvedExtraTasks
  const allTasks     = [...allScheduledTasks, ...allExtraTasks]
  const pendingTasks = allTasks.filter(t => !done[t.id])
  const tagsForTask = task => Array.isArray(taskTags[task.id]) ? taskTags[task.id] : []
  const availableTags = [...new Set(pendingTasks.flatMap(tagsForTask))].sort((a, b) => a.localeCompare(b, 'pt'))
  const matchesActiveTag = task => !activeTaskTag || tagsForTask(task).includes(activeTaskTag)
  const taggedPendingTasks = pendingTasks.filter(matchesActiveTag)

  useEffect(() => {
    if (activeTaskTag && !availableTags.includes(activeTaskTag)) setActiveTaskTag('')
  }, [activeTaskTag, availableTags.join('\u0000')])

  const saveTagsForTask = (taskId, tags) => setTaskTags(prev => {
    const next = { ...prev }
    if (tags.length) next[taskId] = tags
    else delete next[taskId]
    return next
  })
  const toggleTaskTagFilter = tag => setActiveTaskTag(current => current === tag ? '' : tag)

  useEffect(() => {
    if (dateStr !== today.toDateString()) return
    console.log('[DailyView] Estado atual da pagina Hoje:', {
      dateStr,
      allTaskIdsSample: allTasks.slice(0, 12).map(t => t.id),
      pendingTaskIdsSample: pendingTasks.slice(0, 12).map(t => t.id),
      doneIdsSample: Object.keys(done).filter(id => done[id]).slice(0, 12),
    })
  }, [dateStr, allTasks, pendingTasks, done, today])

  const byQuadrant = {}
  Object.keys(QUADRANTS).forEach(q => { byQuadrant[q] = [] })
  taggedPendingTasks.forEach(task => {
    const q = getQuadrant(task.id, task.label)
    if (taskFilter === 'all' || taskFilter === q) byQuadrant[q].push(task)
  })

  const orderedQuadrants = currentEnergy
    ? currentEnergy.quadrantOrder
    : ['Q1','Q2','Q3','Q4']

  const allIds    = allTasks.map(t => t.id)
  const doneCount = allIds.filter(id => done[id]).length
  const allCount  = allIds.length
  const pct       = allCount === 0 ? 0 : Math.round((doneCount / allCount) * 100)
  const pendingMins = pendingTasks.filter(t => t.mins).reduce((a, t) => a + t.mins, 0)
  const renderTagEditor = (task, style) => (
    <TaskTagEditor
      taskId={task.id}
      tags={tagsForTask(task)}
      activeTag={activeTaskTag}
      onFilter={toggleTaskTagFilter}
      onSave={saveTagsForTask}
      style={style}
    />
  )

  const [confetti, setConfetti] = useState([])
  const confettiShownDates = useRef(new Set())
  const snoozedIds = useRef(new Set())
  const COLORS = ['#f9a8d4','#c4b5fd','#fdba74','#86efac','#93c5fd','#fde68a','#f87171']

  useEffect(() => { snoozedIds.current = new Set() }, [dateStr])

  useEffect(() => {
    const snoozedInScope = allIds.filter(id => snoozedIds.current.has(id)).length
    const realTotal = allCount - snoozedInScope
    const realDone  = doneCount - snoozedInScope
    const realPct   = realTotal === 0 ? 0 : Math.round((realDone / realTotal) * 100)

    const extraTasks = JSON.parse(localStorage.getItem("extra-tasks") || "[]");
    const hasPendingExtra = extraTasks.some(t => !loadDone(selectedDate)[t.id]);
    const hasAnyDone = Object.values(loadDone(selectedDate)).some(Boolean);
    if (realPct === 100 && !hasPendingExtra && hasAnyDone && !confettiShownDates.current.has(dateStr)) {
      confettiShownDates.current.add(dateStr)
      const pieces = Array.from({ length: 25 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        duration: 1.8 + Math.random() * 1.4,
        delay: Math.random() * 0.8,
        color: COLORS[i % COLORS.length],
        size: 6 + Math.random() * 6,
      }))
      setConfetti(pieces)
      setTimeout(() => setConfetti([]), 4000)
    }
    if (realPct < 100) confettiShownDates.current.delete(dateStr)
  }, [pct, allCount, doneCount, dateStr])

  function renderTask(task, q, qKey) {
    const subject = task.subjectKey ? SUBJECTS[task.subjectKey] : null

    return (
      <div key={task.id} style={{ marginBottom: 3 }}>
        <div
          style={{
            display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
            background: 'rgba(255,255,255,0.75)', borderRadius: 'var(--r)',
            padding: '7px 10px',
          }}
        >
          <div
            style={{ width: 16, height: 16, borderRadius: '50%', border: `1.5px solid ${q.border}`, flexShrink: 0, cursor: 'pointer' }}
            onClick={() => check(task.id)}
          />
          {(subject?.emoji || task.emoji) && <span style={{ fontSize: 'var(--t-body)' }}>{subject?.emoji || task.emoji}</span>}
          <span style={{ fontSize: 'var(--t-caption)', fontWeight: 500, color: q.text, flex: 1, lineHeight: 1.3 }}>
            {task.label}
            {task.recurrence && <span style={{ fontSize: 'var(--t-caption)', marginLeft: 4, opacity: 0.6 }}>{task.recurrence === 'daily' ? '🔁' : '📅'}</span>}
          </span>
          {task.mins && <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: q.text, opacity: 0.6, flexShrink: 0 }}>{task.mins}min</span>}
          {scheduledLabels.has(task.label) && (
            <span title="Já tem bloco no horário" style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: '#16a34a', background: 'var(--green-50)', border: '1px solid #86efac', borderRadius: 50, padding: '1px 6px', flexShrink: 0 }}>
              📅
            </span>
          )}
          {task.isExtra ? (
            <button
              onClick={e => { e.stopPropagation(); removeExtra(task.id) }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: q.text, opacity: 0.4, padding: '0 2px', display: 'flex', alignItems: 'center' }}
            >
              <X size={11} />
            </button>
          ) : (
            <button
              onClick={e => { e.stopPropagation(); hideScheduled(task) }}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: q.text, opacity: 0.4, padding: '0 2px', display: 'flex', alignItems: 'center' }}
            >
              <X size={11} />
            </button>
          )}
          <button
            onClick={e => { e.stopPropagation(); snoozeTask(task) }}
            title="Adiar para amanhã"
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--t-body)', color: q.text, opacity: 0.5, padding: '0 2px', lineHeight: 1 }}
          >↪</button>
          <button
            onClick={e => { e.stopPropagation(); setEditingId(editingId === task.id ? null : task.id) }}
            style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 'var(--t-caption)', color: q.text, opacity: 0.5, padding: '0 2px' }}
            title="Mover para outro quadrante"
          >↕</button>
          {renderTagEditor(task, { flexBasis: 'calc(100% - 24px)', marginLeft: 24 })}
        </div>

        {editingId === task.id && (
          <div style={{
            background: 'var(--white)', border: '1px solid var(--gray-200)',
            borderRadius: 'var(--r)', padding: '6px', marginTop: 4,
            boxShadow: 'var(--shadow)', zIndex: 10, position: 'relative',
          }}>
            <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', fontWeight: 600, marginBottom: 4, paddingLeft: 4 }}>Mover para:</p>
            {Object.entries(QUADRANTS).map(([k, qOpt]) => (
              <button
                key={k}
                onClick={() => setQuadrant(task.id, k)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6,
                  width: '100%', padding: '5px 8px', borderRadius: 6,
                  border: 'none', background: k === qKey ? qOpt.color : 'transparent',
                  cursor: 'pointer', fontFamily: 'inherit',
                  fontSize: 'var(--t-caption)', fontWeight: 600, color: qOpt.text, textAlign: 'left',
                }}
              >
                {qOpt.emoji} {qOpt.label}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="fade-in">
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
      {confetti.map(p => (
        <div key={p.id} className="confetti-piece" style={{
          left: `${p.left}%`,
          background: p.color,
          width: p.size,
          height: p.size,
          animationDuration: `${p.duration}s`,
          animationDelay: `${p.delay}s`,
        }} />
      ))}
      {/* Header */}
      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 22 }}>
        <div>
          <h1 className="daily-page-title">Hoje</h1>
          <p className="subtitle" style={{ marginTop: 5 }}>
            {selectedDate.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}
            {' · '}
            {allCount === 0 ? 'Tudo livre por agora' : <><b style={{ color: 'var(--accent-500)', fontWeight: 700 }}>{doneCount}/{allCount}</b> feitas{pendingMins > 0 ? ` · ~${pendingMins} min por fazer` : ''}</>}
          </p>
        </div>
        {allCount > 0 && (
          <button
            onClick={() => setShowMatrix(v => !v)}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '7px 14px', borderRadius: 50,
              border: '1px solid var(--gray-200)',
              background: showMatrix ? 'var(--accent-100)' : 'transparent',
              color: showMatrix ? 'var(--accent-500)' : 'var(--gray-500)',
              fontFamily: 'inherit', fontWeight: 600, fontSize: 'var(--t-caption)', cursor: 'pointer',
            }}
          >
            <Settings2 size={13} />
            {showMatrix ? 'Vista normal' : 'Matriz'}
          </button>
        )}
      </div>

      <PendingReviews settings={settings} />

      {/* Progress — hairline sutil */}
      {allCount > 0 && (
        <div className="progress-bar-wrap" style={{ height: 4, marginBottom: 24 }}>
          <div className="progress-bar-fill" style={{ width: `${pct}%` }} />
        </div>
      )}

      {availableTags.length > 0 && (
        <div aria-label="Filtrar tarefas por etiqueta" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', marginRight: 2 }}>Etiquetas</span>
          <button type="button" aria-pressed={!activeTaskTag} onClick={() => setActiveTaskTag('')}
            style={{ border: `1px solid ${!activeTaskTag ? 'var(--accent-400)' : 'var(--gray-200)'}`, borderRadius: 999, padding: '4px 9px', background: !activeTaskTag ? 'var(--accent-50)' : 'var(--white)', color: 'var(--gray-600)', font: 'inherit', fontSize: 'var(--t-caption)', cursor: 'pointer' }}>
            Todas
          </button>
          {availableTags.map(tag => {
            const count = pendingTasks.filter(task => tagsForTask(task).includes(tag)).length
            const active = activeTaskTag === tag
            return (
              <button key={tag} type="button" aria-pressed={active} onClick={() => toggleTaskTagFilter(tag)}
                style={{ border: `1px solid ${active ? 'var(--accent-400)' : 'var(--gray-200)'}`, borderRadius: 999, padding: '4px 9px', background: active ? 'var(--accent-50)' : 'var(--white)', color: 'var(--gray-600)', font: 'inherit', fontSize: 'var(--t-caption)', cursor: 'pointer' }}>
                {tag} <span style={{ color: 'var(--gray-400)' }}>{count}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Energy selector */}
      {showMatrix && allCount > 0 && (
        <div style={{
          background: 'var(--white)', border: '1px solid var(--gray-100)',
          borderRadius: 'var(--r)', padding: '14px 16px', marginBottom: 14,
          boxShadow: 'var(--shadow)',
        }}>
          <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', letterSpacing: 0.5, marginBottom: 8 }}>
            Como está a tua energia?
          </p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {ENERGY_LEVELS.map(e => {
              const isActive = energyLevels[energyKey] === e.id
              return (
                <button
                  key={e.id}
                  onClick={() => setEnergy(energyKey, e.id)}
                  style={{
                    padding: '7px 14px', borderRadius: 50,
                    border: `2px solid ${isActive ? e.color : 'var(--gray-200)'}`,
                    background: isActive ? e.bg : 'var(--white)',
                    color: isActive ? e.color : 'var(--gray-500)',
                    fontFamily: 'inherit', fontWeight: 700, fontSize: 'var(--t-body)', cursor: 'pointer',
                    transition: 'all 0.15s',
                  }}
                >
                  {e.emoji} {e.label}
                </button>
              )
            })}
          </div>

          {currentEnergy && (
            <p style={{
              marginTop: 10, fontSize: 'var(--t-caption)', color: currentEnergy.color,
              fontWeight: 600, background: currentEnergy.bg,
              padding: '6px 12px', borderRadius: 'var(--r)', display: 'inline-block',
            }}>
              💡 {currentEnergy.tip}
            </p>
          )}
        </div>
      )}

      {/* Matrix view */}
      {showMatrix && allCount > 0 && (
        <div style={{ marginBottom: 16 }}>
          {currentEnergy ? (
            <>
              <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', letterSpacing: 0.6, marginBottom: 8 }}>
                Ordem sugerida com energia {currentEnergy.emoji} {currentEnergy.label}
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {orderedQuadrants.map(qKey => {
                  const q = QUADRANTS[qKey]
                  const tasks = byQuadrant[qKey]
                  if (tasks.length === 0) return null
                  return (
                    <div key={qKey} style={{
                      background: q.color, border: `1.5px solid ${q.border}`,
                      borderRadius: 'var(--r)', padding: '12px 14px',
                    }}>
                      <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: q.text, marginBottom: 8 }}>
                        {q.emoji} {q.label}
                      </p>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {tasks.map(task => renderTask(task, q, qKey))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <div>
              <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', letterSpacing: 0.6, marginBottom: 8 }}>
                Seleciona a tua energia para ver a ordem sugerida · clica numa tarefa para a mover
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {Object.entries(QUADRANTS).map(([qKey, q]) => (
                  <div key={qKey} style={{
                    background: q.color, border: `1.5px solid ${q.border}`,
                    borderRadius: 'var(--r)', padding: '12px 14px', minHeight: 80,
                  }}>
                    <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: q.text, marginBottom: 8 }}>
                      {q.emoji} {q.label}
                    </p>
                    {byQuadrant[qKey].length === 0
                      ? <p style={{ fontSize: 'var(--t-caption)', color: q.text, opacity: 0.4, fontStyle: 'italic' }}>Nada aqui</p>
                      : byQuadrant[qKey].map(task => renderTask(task, q, qKey))
                    }
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Normal view */}
      {!showMatrix && (
        <div key={`today-normal-${dateStr}-${widgetSyncVersion}`}>
        {(() => {
          const scheduledKeys = new Set(schedule.map(g => g.subjectKey))
          const orphanKeys = [...new Set(
            subjectLinkedExtras.filter(t => !done[t.id] && !scheduledKeys.has(t.subjectKey)).map(t => t.subjectKey)
          )]
          const allGroups = [
            ...schedule.map(g => ({ subjectKey: g.subjectKey, tasks: g.tasks.filter(t => !hiddenIds.includes(t.id)), isScheduled: true })),
            ...orphanKeys.map(key => ({ subjectKey: key, tasks: [], isScheduled: false })),
          ]
          return allGroups.map(({ subjectKey, tasks, isScheduled }) => {
            const subject      = SUBJECTS[subjectKey]
            if (!subject) return null
            const visibleTasks = tasks.filter(t => !done[t.id] && matchesActiveTag(t))
            const extraForSub  = subjectLinkedExtras.filter(t => t.subjectKey === subjectKey && !done[t.id] && matchesActiveTag(t))
            if (visibleTasks.length === 0 && extraForSub.length === 0) return null
            const doneSub = tasks.filter(t => done[t.id]).length
            return (
              <div className="subject-group" key={subjectKey}>
                <div className="subject-header">
                  <div className="subject-dot" style={{ background: subject.color }} />
                  <span className="subject-name">{subject.emoji} {subject.name}</span>
                  {isScheduled && <span className="subject-count">{doneSub} / {tasks.length}</span>}
                </div>
                <div className="task-list">
                  {visibleTasks.map(task => (
                    <div key={task.id} className="task-item" style={{ flexWrap: 'wrap' }}>
                      <div className="task-checkbox" style={{ cursor: 'pointer' }} onClick={() => check(task.id)}><Check size={13} color="#fff" strokeWidth={3} /></div>
                      <span className="task-label">{task.label}</span>
                      {task.mins && <span className="task-mins">{task.mins} min</span>}
                      {scheduledLabels.has(task.label) && <span className="task-sched">📅 agendada</span>}
                      {task.highlight && <span className="task-highlight">{isWeekend ? 'fim de semana' : 'última aula'}</span>}
                      <div className="task-actions">
                        <button
                          onClick={e => { e.stopPropagation(); snoozeTask({ ...task, subjectKey, isExtra: false }) }}
                          title="Adiar para amanhã"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)', padding: '0 4px', fontSize: 'var(--t-body)', lineHeight: 1 }}
                        >↪</button>
                        <button onClick={e => { e.stopPropagation(); hideScheduled(task) }}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)', padding: '0 2px', display: 'flex', alignItems: 'center' }}>
                          <X size={12} />
                        </button>
                      </div>
                      {renderTagEditor(task, { flexBasis: 'calc(100% - 27px)', marginLeft: 27 })}
                    </div>
                  ))}
                  {extraForSub.map(task => (
                    <div key={task.id} className="task-item" style={{ flexWrap: 'wrap' }}>
                      <div className="task-checkbox" style={{ cursor: 'pointer' }} onClick={() => check(task.id)}><Check size={13} color="#fff" strokeWidth={3} /></div>
                      <span className="task-label">{task.label}</span>
                      {task.mins && <span className="task-mins">{task.mins} min</span>}
                      {task.recurrence && <span style={{ fontSize: 'var(--t-caption)', opacity: 0.45, flexShrink: 0 }}>{task.recurrence === 'daily' ? '🔁' : '📅'}</span>}
                      <div className="task-actions">
                        <button onClick={e => { e.stopPropagation(); snoozeTask(task) }} title="Adiar para amanhã"
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)', padding: '0 4px', fontSize: 'var(--t-body)', lineHeight: 1 }}>↪</button>
                        <button onClick={e => { e.stopPropagation(); removeExtra(task.id) }}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)', padding: '0 2px', display: 'flex', alignItems: 'center' }}>
                          <X size={12} />
                        </button>
                      </div>
                      {renderTagEditor(task, { flexBasis: 'calc(100% - 27px)', marginLeft: 27 })}
                    </div>
                  ))}
                </div>
              </div>
            )
          })
        })()}
        </div>
      )}

      {allCount > 0 && doneCount === allCount && (
        <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--rose-400)', fontWeight: 700, fontSize: '1rem' }}>
          🎉 Dia concluído! Orgulho de ti!
        </div>
      )}

      {/* Extra tasks */}
      <div style={{ marginTop: 20, borderTop: '1px solid var(--gray-100)', paddingTop: 20 }}>
        <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', letterSpacing: 0.5, marginBottom: 10 }}>
          Tarefas extra
        </p>

        {!showMatrix && trueExtraTasks.filter(t => !done[t.id] && matchesActiveTag(t)).length > 0 && (
          <div key={`today-extra-${dateStr}-${widgetSyncVersion}`}>
          <div style={{ marginBottom: 10, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {trueExtraTasks.filter(t => !done[t.id] && matchesActiveTag(t)).map((task, i) => (
              <div
                key={task.id}
                draggable
                onDragStart={() => onExtraDragStart(i)}
                onDragOver={(e) => onExtraDragOver(e, i)}
                onDragEnd={onExtraDragEnd}
                className="task-item"
                style={{ cursor: 'grab', opacity: dragIdx === i ? 0.4 : 1, flexWrap: 'wrap' }}
              >
                <div className="task-checkbox" style={{ border: '1.5px solid var(--gray-300)', cursor: 'pointer' }} onClick={() => check(task.id)}>
                  <Check size={13} color="transparent" strokeWidth={3} />
                </div>
                {task.emoji
                  ? <span style={{ fontSize: '1rem', flexShrink: 0, lineHeight: 1 }}>{task.emoji}</span>
                  : null
                }
                <span className="task-label" style={{ color: 'var(--gray-700)' }}>{task.label}</span>
                {task.mins && <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', flexShrink: 0, marginLeft: 'auto' }}>{task.mins}min</span>}
                {task.recurrence && <span style={{ fontSize: 'var(--t-caption)', opacity: 0.45, flexShrink: 0 }}>{task.recurrence === 'daily' ? '🔁' : '📅'}</span>}
                <button onClick={e => { e.stopPropagation(); snoozeTask(task) }} title="Adiar para amanhã"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-300)', padding: '0 3px', fontSize: 'var(--t-body)', lineHeight: 1, flexShrink: 0 }}>↪</button>
                <button onClick={e => { e.stopPropagation(); removeExtra(task.id) }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-300)', padding: '0 2px', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                  <X size={12} />
                </button>
                {renderTagEditor(task, { flexBasis: 'calc(100% - 25px)', marginLeft: 25 })}
              </div>
            ))}
          </div>
          </div>
        )}

        {/* Add form */}
        <div className="extra-input-row">
          <input
            type="text"
            placeholder="Nova tarefa..."
            value={newTask}
            onChange={e => setNewTask(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && addExtra()}
            style={{ flex: 1, fontFamily: 'inherit', fontSize: 'var(--t-body)', border: '1.5px solid var(--gray-200)', borderRadius: 'var(--r)', padding: '7px 12px', background: 'var(--white)', color: 'var(--gray-900)', outline: 'none' }}
          />
          <button className="btn btn-primary" onClick={addExtra} style={{ flexShrink: 0, padding: '7px 14px' }}>
            <Plus size={14} />
          </button>
        </div>
        {addedTask && <p className="task-added-notice">Adicionada à lista</p>}

        <button
          className="extra-options-toggle"
          onClick={() => { setShowExtraOptions(value => !value); setShowUrgency(false) }}
          aria-expanded={showExtraOptions}
        >
          <Settings2 size={13} />
          {showExtraOptions ? 'Ocultar opções' : 'Mais opções'}
        </button>

        {showExtraOptions && (
          <div className="extra-options-panel">
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 'var(--t-caption)', fontWeight: 650, color: 'var(--gray-400)', flexShrink: 0 }}>Ícone</span>
              {[...new Map(Object.values(SUBJECTS).filter(s => s.emoji).map(s => [s.emoji, s])).values()].map(s => (
                <button key={s.emoji} onClick={() => setNewTaskEmoji(prev => prev === s.emoji ? '' : s.emoji)} title={s.name}
                  style={{ padding: '3px 7px', border: `1px solid ${newTaskEmoji === s.emoji ? 'var(--accent-400)' : 'var(--gray-200)'}`, borderRadius: 6, background: newTaskEmoji === s.emoji ? 'var(--accent-50)' : 'transparent', cursor: 'pointer', fontSize: 'var(--t-body)', lineHeight: 1 }}>
                  {s.emoji}
                </button>
              ))}
              <input
                type="text" placeholder="✏️" value={newTaskEmoji}
                onChange={e => setNewTaskEmoji(e.target.value)} maxLength={2}
                style={{ width: 34, textAlign: 'center', fontSize: 'var(--t-body)', fontFamily: 'inherit', border: '1px solid var(--gray-200)', borderRadius: 6, padding: '3px 4px', background: 'var(--white)', color: 'var(--gray-900)', outline: 'none' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative' }}>
                <button onClick={() => setShowUrgency(value => !value)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', border: '1px solid var(--gray-200)', borderRadius: 7, background: 'var(--white)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600, fontSize: 'var(--t-caption)', color: 'var(--gray-600)' }}>
                  Urgência {showUrgency ? '▴' : '▾'}
                </button>
                {showUrgency && (
                  <>
                    <div onClick={() => setShowUrgency(false)} style={{ position: 'fixed', inset: 0, zIndex: 50 }} />
                    <div style={{ position: 'absolute', top: '100%', left: 0, marginTop: 6, zIndex: 51, background: 'var(--white)', border: '1px solid var(--gray-200)', borderRadius: 'var(--r)', boxShadow: '0 10px 30px rgba(0,0,0,0.14)', padding: 6, display: 'flex', flexDirection: 'column', gap: 3, minWidth: 210 }}>
                      {Object.entries(QUADRANTS).map(([id, q]) => (
                        <button key={id} onClick={() => { setNewTaskQuadrant(id); setShowUrgency(false) }}
                          style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: `1.5px solid ${newTaskQuadrant === id ? q.border : 'transparent'}`, borderRadius: 'var(--r)', background: newTaskQuadrant === id ? q.color : 'transparent', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 600, fontSize: 'var(--t-body)', color: newTaskQuadrant === id ? q.text : 'var(--gray-700)', textAlign: 'left', whiteSpace: 'nowrap' }}>
                          {q.emoji} {q.label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <input
                type="number" min={5} max={480} placeholder="Minutos"
                value={newTaskMins} onChange={e => setNewTaskMins(e.target.value)}
                style={{ width: 90, fontFamily: 'inherit', fontSize: 'var(--t-caption)', border: '1px solid var(--gray-200)', borderRadius: 7, padding: '6px 8px', background: 'var(--white)', color: 'var(--gray-900)', outline: 'none' }}
              />
              <select value={newTaskRecurrence} onChange={e => setNewTaskRecurrence(e.target.value)}
                style={{ fontFamily: 'inherit', fontSize: 'var(--t-caption)', border: '1px solid var(--gray-200)', borderRadius: 7, padding: '6px 8px', background: 'var(--white)', color: 'var(--gray-700)', cursor: 'pointer', outline: 'none' }}>
                <option value="none">Sem recorrência</option>
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
              </select>
            </div>
          </div>
        )}
      </div>

    </div>
  )
}
