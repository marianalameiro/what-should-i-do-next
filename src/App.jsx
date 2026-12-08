import { loadBoards } from './utils/boards'
import { addToInbox } from './utils/inbox'
import { getAssessmentTypeNames } from './utils/deadlineTypes'
import TopicsCovered, { loadTopics } from './components/TopicsCovered'
import MoodPicker from './components/MoodPicker'
import { useState, useEffect, useRef, Component, Fragment, lazy, Suspense } from "react"

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (this.state.error) return (
      <div style={{ padding: 32, fontFamily: 'inherit' }}>
        <p style={{ fontWeight: 700, color: '#dc2626', marginBottom: 8 }}>Erro ao carregar esta página</p>
        <pre style={{ fontSize: 'var(--t-caption)', color: '#71717a', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
          {this.state.error.message}{'\n'}{this.state.error.stack}
        </pre>
        <button onClick={() => this.setState({ error: null })} style={{ marginTop: 16, padding: '6px 14px', borderRadius: 'var(--r)', border: '1px solid #e4e4e7', cursor: 'pointer', fontFamily: 'inherit' }}>
          Tentar novamente
        </button>
      </div>
    )
    return this.props.children
  }
}
import { BookOpen, ListTodo, CalendarDays, Target, Timer, Settings, LogOut, ChevronLeft, ChevronRight, Kanban, Compass, Plus } from 'lucide-react'
import { supabase } from "./lib/supabase"
import { startCloudSync, stopCloudSync } from "./lib/cloudSync"
import { useUserSettings } from "./hooks/useUserSettings"
import { getTasksForDay, getSubjectsMap } from "./data/schedule"
import { CalendarEmoji } from "./components/CalendarEmoji"

import LoginPage from "./components/LoginPage"
import Onboarding from "./components/Onboarding"

const SettingsPage  = lazy(() => import("./components/SettingsPage"))
const CadeiraPage   = lazy(() => import("./components/CadeiraPage"))
const Dashboard     = lazy(() => import("./components/Dashboard"))
const DailyView     = lazy(() => import("./components/DailyView"))
const ExamsView     = lazy(() => import("./components/ExamsView"))
const BalancoPage   = lazy(() => import("./components/BalancoPage"))
const SchedulePage  = lazy(() => import("./components/SchedulePage"))
const BoardsPage    = lazy(() => import("./components/BoardsPage"))
const FutureReviewPage = lazy(() => import("./components/FutureReviewPage"))

const TABS = [
  { id: "dashboard", section: "Dia",       icon: BookOpen,     label: "Diário de Bordo", emoji: "🏠" },
  { id: "today",     section: "Dia",       icon: ListTodo,     label: "Hoje",            emoji: "📋" },
  { id: "schedule",  section: "Planeamento", icon: CalendarDays, label: "Horário",      emoji: <CalendarEmoji /> },
  { id: "exams",     section: "Planeamento", icon: Target,       label: "Exames",        emoji: "🎯" },
  { id: "future",    section: "Organização", icon: Compass,    label: "Futuro",           emoji: "🧭" },
  { id: "boards",    section: "Organização", icon: Kanban,     label: "Quadros",          emoji: "🗂️" },
  { id: "hours",     section: "Progresso", icon: Timer,        label: "Balanço",          emoji: "⏱️" },
  { id: "settings",  section: "Preferências", icon: Settings,  label: "Definições",       emoji: "⚙️" },
]


function readLSArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function readLSObject(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

function readLSValue(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function QuickLogModal({ onClose, settings }) {
  const subjects = (settings?.subjects || []).filter(s => !s.closed)
  const [subject, setSubject] = useState(subjects[0]?.key || '')
  const [hours, setHours]     = useState('')
  const [mins, setMins]       = useState('0')
  const [notes, setNotes]     = useState('')
  const [saved, setSaved]     = useState(false)
  const [mood, setMood]   = useState('')

  const save = () => {
    const h = parseFloat(hours) || 0
    const m = parseInt(mins) || 0
    const total = parseFloat((h + m / 60).toFixed(2))
    if (total <= 0 || !subject) return
    try {
      const sessions = readLSArray('study-sessions')
      sessions.unshift({ id: Date.now(), subject, hours: total, notes, ...(mood ? { mood } : {}), date: new Date().toDateString(), startTime: null })
      localStorage.setItem('study-sessions', JSON.stringify(sessions))
    } catch {}
    setSaved(true)
    if (loadTopics(subject, subjects).length === 0) setTimeout(onClose, 900)
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 9997, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }} onClick={onClose}>
      <div style={{ background: 'var(--white)', borderRadius: 'var(--r)', width: '100%', maxWidth: 400, boxShadow: '0 20px 60px rgba(0,0,0,0.25)', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--gray-100)' }}>
          <p style={{ fontWeight: 800, fontSize: 'var(--t-body)', color: 'var(--gray-800)', margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}><Timer size={15} strokeWidth={1.5} /> Registar sessão</p>
        </div>
        {saved ? (
          <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ textAlign: 'center', fontSize: '1.5rem' }}>✅</div>
            {loadTopics(subject, subjects).length > 0 && (
              <>
                <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-500)', margin: 0 }}>O que cobriste? (assinala para agendar revisões)</p>
                <TopicsCovered subjectKey={subject} subjects={subjects} />
                <button onClick={onClose} style={{ padding: '10px', borderRadius: 'var(--r)', border: '1px solid var(--gray-200)', background: 'var(--white)', fontFamily: 'inherit', cursor: 'pointer', color: 'var(--gray-500)' }}>Fechar</button>
              </>
            )}
          </div>
        ) : (
          <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {subjects.map(s => (
                <button key={s.key} onClick={() => setSubject(s.key)} style={{ padding: '5px 12px', borderRadius: 50, border: `2px solid ${subject === s.key ? s.color : 'var(--gray-200)'}`, background: subject === s.key ? s.color + '33' : 'var(--white)', fontFamily: 'inherit', fontSize: 'var(--t-body)', fontWeight: 700, cursor: 'pointer', color: subject === s.key ? s.textColor : 'var(--gray-500)' }}>
                  {s.emoji} {s.name}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', marginBottom: 4 }}>Horas</label>
                <input type="number" min="0" max="12" step="1" placeholder="0" value={hours} onChange={e => setHours(e.target.value)} autoFocus
                  style={{ width: '100%', fontFamily: 'inherit', fontSize: '1rem', fontWeight: 700, border: '1.5px solid var(--gray-200)', borderRadius: 'var(--r)', padding: '8px 10px', outline: 'none', background: 'var(--white)', boxSizing: 'border-box' }} />
              </div>
              <div style={{ flex: 1 }}>
                <label style={{ display: 'block', fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', marginBottom: 4 }}>Minutos</label>
                <select value={mins} onChange={e => setMins(e.target.value)}
                  style={{ width: '100%', fontFamily: 'inherit', fontSize: '1rem', fontWeight: 700, border: '1.5px solid var(--gray-200)', borderRadius: 'var(--r)', padding: '8px 10px', outline: 'none', background: 'var(--white)', boxSizing: 'border-box' }}>
                  {[0,5,10,15,20,25,30,35,40,45,50,55].map(m => <option key={m} value={m}>{String(m).padStart(2,'0')}</option>)}
                </select>
              </div>
            </div>
            <input type="text" placeholder="Notas (opcional)" value={notes} onChange={e => setNotes(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()}
              style={{ fontFamily: 'inherit', fontSize: 'var(--t-body)', border: '1.5px solid var(--gray-200)', borderRadius: 'var(--r)', padding: '8px 10px', outline: 'none', background: 'var(--white)' }} />
            <MoodPicker value={mood} onChange={setMood} />
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={save} disabled={!subject || (!(parseFloat(hours) > 0) && parseInt(mins) === 0)} style={{ flex: 1, padding: '10px', borderRadius: 'var(--r)', border: 'none', background: 'var(--rose-400)', color: '#fff', fontFamily: 'inherit', fontWeight: 700, fontSize: 'var(--t-body)', cursor: 'pointer', opacity: (!subject || (!(parseFloat(hours) > 0) && parseInt(mins) === 0)) ? 0.5 : 1 }}>
                Guardar
              </button>
              <button onClick={onClose} style={{ padding: '10px 16px', borderRadius: 'var(--r)', border: '1px solid var(--gray-200)', background: 'var(--white)', fontFamily: 'inherit', cursor: 'pointer', color: 'var(--gray-500)' }}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function CommandPalette({ onClose, onNavigate }) {
  const [query, setQuery] = useState('')
  const [sel, setSel] = useState(0)
  const [captureError, setCaptureError] = useState('')
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])

  const navItems = TABS.map(t => ({ ...t, type: 'nav', action: () => onNavigate(t.id) }))
  const addTodayTask = (text) => {
    const raw = localStorage.getItem('extra-tasks')
    const tasks = raw ? JSON.parse(raw) : []
    if (!Array.isArray(tasks)) throw new Error('A lista de tarefas de hoje não é válida.')
    const today = new Date()
    tasks.push({
      id: `extra-${Date.now()}`,
      label: text.trim(),
      isExtra: true,
      emoji: null,
      mins: null,
      recurrence: null,
      createdDow: today.getDay(),
      createdDate: today.toDateString(),
    })
    localStorage.setItem('extra-tasks', JSON.stringify(tasks))
  }
  const captureToday = (text) => {
    try {
      addTodayTask(text)
      onNavigate('today')
      return true
    } catch (error) {
      setCaptureError(error.message || 'Não foi possível adicionar a tarefa a Hoje.')
      return false
    }
  }

  const searchItems = (() => {
    if (!query.trim()) return []
    const q = query.toLowerCase()
    const results = []
    try {
      const sessions = readLSArray('study-sessions')
      sessions.filter(s => (s.subject || '').toLowerCase().includes(q) || (s.notes || '').toLowerCase().includes(q))
        .slice(0, 4).forEach(s => results.push({
          id: `session-${s.id}`, emoji: '⏱️', type: 'session',
          label: s.subject || 'Sessão', sub: `${s.hours}h · ${s.date}${s.notes ? ' · ' + s.notes.slice(0, 40) : ''}`,
          action: () => onNavigate('hours'),
        }))
    } catch {}
    try {
      const closedNames = new Set((readLSObject('user-settings').subjects || []).filter(s => s.closed).map(s => s.name))
      const exams = readLSArray('exams').filter(e => !closedNames.has(e.subject))
      exams.filter(e => (e.subject || '').toLowerCase().includes(q) || (e.type || '').toLowerCase().includes(q))
        .slice(0, 3).forEach(e => results.push({
          id: `exam-${e.id}`, emoji: '🎯', type: 'exam',
          label: e.subject || 'Exame', sub: `${e.type || ''} · ${e.date ? new Date(e.date + 'T12:00:00').toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' }) : ''}`,
          action: () => onNavigate('exams'),
        }))
    } catch {}
    try {
      loadBoards().forEach(b => b.cards
        .filter(c => (c.title || '').toLowerCase().includes(q) || (c.notes || '').toLowerCase().includes(q))
        .slice(0, 4)
        .forEach(c => results.push({
          id: 'card-' + c.id, emoji: '🗂️', type: 'card',
          label: c.title, sub: b.name,
          action: () => {
            try { sessionStorage.setItem('boards-open', JSON.stringify({ boardId: b.id, cardId: c.id })) } catch {}
            onNavigate('boards')
          },
        })))
    } catch {}
    try {
      const settings = readLSObject('user-settings')
      const today = new Date()
      const todayStr = today.toDateString()
      const done = readLSObject(`tasks-${todayStr}`)
      const subjectNames = Object.fromEntries((settings.subjects || []).map(subject => [subject.key, subject.name]))
      getTasksForDay(today.getDay(), settings).forEach(group => {
        group.tasks
          .filter(task => (task.label || '').toLowerCase().includes(q) || (subjectNames[group.subjectKey] || '').toLowerCase().includes(q))
          .forEach(task => results.push({
            id: `today-task-${task.id}`,
            emoji: done[task.id] ? '✅' : '☐',
            type: 'task',
            label: task.label,
            sub: `${subjectNames[group.subjectKey] || ''} · Hoje`,
            action: () => onNavigate('today'),
          }))
      })
      readLSArray('extra-tasks').filter(task => {
        if (task.recurrence === 'daily') return true
        if (task.recurrence === 'weekly') return task.createdDow === today.getDay()
        let rawDate = task.createdDate
        if (!rawDate) {
          const timestamp = parseInt(String(task.id || '').replace('extra-', ''), 10)
          if (Number.isFinite(timestamp) && timestamp > 1e12) rawDate = new Date(timestamp).toDateString()
        }
        if (!rawDate) return true
        const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
          ? new Date(`${rawDate}T12:00:00`)
          : new Date(rawDate)
        return !Number.isNaN(parsedDate.getTime()) && parsedDate.toDateString() === todayStr
      }).filter(task => (task.label || '').toLowerCase().includes(q))
        .forEach(task => results.push({
          id: `today-extra-${task.id}`,
          emoji: done[task.id] ? '✅' : '☐',
          type: 'task',
          label: task.label,
          sub: 'Tarefa extra · Hoje',
          action: () => onNavigate('today'),
        }))
    } catch {}
    return results
  })()

  const allItems = query.trim()
    ? [
        ...navItems.filter(i => i.label.toLowerCase().includes(query.toLowerCase())),
        ...searchItems,
        { id: 'today-add', emoji: '☀️', type: 'capture', label: 'Adicionar tarefa a Hoje', sub: query.trim(), action: () => captureToday(query) },
        { id: 'inbox-add', emoji: '📥', type: 'inbox', label: 'Guardar na caixa de entrada', sub: query.trim(), action: () => addToInbox(query) },
      ]
    : navItems

  const filtered = allItems

  const handleKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel(s => Math.min(s + 1, filtered.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setSel(s => Math.max(s - 1, 0)) }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && query.trim()) { e.preventDefault(); addToInbox(query); onClose(); return }
    if (e.key === 'Enter' && filtered[sel]) {
      if (filtered[sel].action() !== false) onClose()
    }
  }

  const TYPE_LABEL = { nav: 'Páginas', task: 'Tarefas de hoje', session: 'Sessões', exam: 'Exames', inbox: 'Captura rápida', capture: 'Captura rápida', card: 'Cartões' }

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 120 }}
      onClick={onClose}
    >
      <div
        style={{ background: 'var(--white)', borderRadius: 'var(--r)', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', width: 500, maxWidth: '90vw', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--gray-100)' }}>
          <span style={{ fontSize: '1rem' }}>🔍</span>
          <input
            ref={inputRef}
            value={query}
            onChange={e => { setQuery(e.target.value); setSel(0) }}
            onKeyDown={handleKey}
            placeholder="Pesquisar, ou escrever uma ideia (⌘↵ guarda na caixa de entrada)"
            style={{ flex: 1, border: 'none', outline: 'none', fontFamily: 'inherit', fontSize: 'var(--t-body)', background: 'transparent', color: 'var(--gray-900)' }}
          />
          <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', fontWeight: 700 }}>ESC</span>
        </div>
        {captureError && <p role="alert" style={{ padding: '8px 16px', color: 'var(--red-500)', fontSize: 'var(--t-caption)' }}>{captureError}</p>}
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          {filtered.length === 0 ? (
            <p style={{ padding: '20px 16px', color: 'var(--gray-400)', fontSize: 'var(--t-body)', textAlign: 'center' }}>Nenhum resultado para "{query}"</p>
          ) : (() => {
            const els = []
            let lastType = null
            filtered.forEach((item, i) => {
              if (item.type !== lastType) {
                lastType = item.type
                els.push(
                  <p key={`hd-${item.type}`} style={{ padding: '6px 16px 2px', fontSize: 'var(--t-caption)', fontWeight: 800, color: 'var(--gray-400)', letterSpacing: '0.06em', margin: 0 }}>
                    {TYPE_LABEL[item.type] || item.type}
                  </p>
                )
              }
              els.push(
                <button
                  key={item.id}
                  onClick={() => { if (item.action() !== false) onClose() }}
                  style={{
                    width: '100%', padding: '9px 16px', border: 'none', textAlign: 'left',
                    background: i === sel ? 'var(--pink-50)' : 'transparent',
                    fontFamily: 'inherit', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10,
                    color: 'var(--gray-800)',
                  }}
                >
                  <span style={{ fontSize: '1rem', flexShrink: 0, display: 'flex', alignItems: 'center' }}>
                    {item.icon ? <item.icon size={16} strokeWidth={1.5} /> : item.emoji}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 'var(--t-body)', fontWeight: i === sel ? 700 : 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
                    {item.sub && <span style={{ display: 'block', fontSize: 'var(--t-caption)', color: 'var(--gray-400)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.sub}</span>}
                  </span>
                </button>
              )
            })
            return els
          })()}
        </div>
        <div style={{ padding: '8px 16px', borderTop: '1px solid var(--gray-100)', fontSize: 'var(--t-caption)', color: 'var(--gray-400)', display: 'flex', gap: 12 }}>
          <span>↑↓ navegar</span><span>↵ abrir</span><span>esc fechar</span>
        </div>
      </div>
    </div>
  )
}

function PomodoroSubjectPicker({ subjects, onClose, onSelect }) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 9998, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={onClose}
    >
      <div
        style={{ background: 'var(--white)', borderRadius: 'var(--r)', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', width: 360, maxWidth: '90vw' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--gray-100)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--gray-900)', margin: 0 }}>⏱ Começar Pomodoro</p>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)', fontSize: '1.1rem', lineHeight: 1 }}>✕</button>
        </div>
        <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {subjects.map(s => (
            <button
              key={s.key}
              onClick={() => onSelect(s)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '11px 14px', borderRadius: 'var(--r)',
                border: `1.5px solid ${s.color || 'var(--gray-200)'}22`,
                background: (s.color || '#f43f5e') + '0f',
                cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left',
                transition: 'background 0.12s',
              }}
              onMouseEnter={e => e.currentTarget.style.background = (s.color || '#f43f5e') + '22'}
              onMouseLeave={e => e.currentTarget.style.background = (s.color || '#f43f5e') + '0f'}
            >
              <span style={{ fontSize: '1.3rem', lineHeight: 1 }}>{s.emoji}</span>
              <span style={{ fontWeight: 700, fontSize: 'var(--t-body)', color: 'var(--gray-900)' }}>{s.name}</span>
            </button>
          ))}
        </div>
        <div style={{ padding: '10px 22px', borderTop: '1px solid var(--gray-100)', fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>
          Pressiona <kbd style={{ fontFamily: 'monospace', fontSize: '0.68rem', fontWeight: 700, background: 'var(--gray-100)', border: '1px solid var(--gray-300)', borderRadius: 4, padding: '1px 5px' }}>ESC</kbd> para fechar
        </div>
      </div>
    </div>
  )
}

function ShortcutsModal({ onClose }) {
  const GROUPS = [
    {
      title: 'Navegação',
      items: [
        { keys: ['1–9'],    desc: 'Ir para página' },
        { keys: ['D'],      desc: 'Descer na página' },
        { keys: ['U'],      desc: 'Subir na página' },
        { keys: ['ESC'],    desc: 'Fechar / voltar' },
      ],
    },
    {
      title: 'Sessões & Timer',
      items: [
        { keys: ['S'],      desc: 'Iniciar Pomodoro (escolher cadeira)' },
        { keys: ['Space'],  desc: 'Pausar / retomar Pomodoro' },
      ],
    },
    {
      title: 'Pesquisa',
      items: [
        { keys: ['⌘', 'K'], desc: 'Pesquisa rápida' },
        { keys: ['?'],      desc: 'Esta folha de atalhos' },
      ],
    },
  ]

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 9998, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}
      onClick={onClose}
    >
      <div
        style={{ background: 'var(--white)', borderRadius: 'var(--r)', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', width: 460, maxWidth: '90vw' }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--gray-100)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <p style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--gray-900)', margin: 0 }}>Atalhos de teclado</p>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)', fontSize: '1.1rem', lineHeight: 1 }}>✕</button>
        </div>
        <div style={{ padding: '20px 22px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px 32px' }}>
          {GROUPS.map(g => (
            <div key={g.title}>
              <p style={{ fontSize: 'var(--t-caption)', fontWeight: 800, color: 'var(--gray-400)', letterSpacing: '0.07em', marginBottom: 10 }}>{g.title.toUpperCase()}</p>
              {g.items.map(item => (
                <div key={item.desc} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9, gap: 12 }}>
                  <span style={{ fontSize: 'var(--t-body)', color: 'var(--gray-600)' }}>{item.desc}</span>
                  <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                    {item.keys.map((k, i) => (
                      <kbd key={i} style={{ fontFamily: 'monospace', fontSize: '0.72rem', fontWeight: 700, background: 'var(--gray-100)', border: '1px solid var(--gray-300)', borderRadius: 5, padding: '3px 7px', color: 'var(--gray-700)', lineHeight: 1.4, whiteSpace: 'nowrap' }}>{k}</kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{ padding: '10px 22px', borderTop: '1px solid var(--gray-100)', fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>
          Pressiona <kbd style={{ fontFamily: 'monospace', fontSize: '0.68rem', fontWeight: 700, background: 'var(--gray-100)', border: '1px solid var(--gray-300)', borderRadius: 4, padding: '1px 5px' }}>ESC</kbd> para fechar
        </div>
      </div>
    </div>
  )
}

const isElectron = typeof window !== "undefined" && window.electronAPI


export default function App() {
  const [tab, setTab] = useState("dashboard")
  const [activeSubjectKey, setActiveSubjectKey] = useState(null)
  const [session, setSession] = useState(undefined)
  const [dragging, setDragging] = useState(false)
  const [pomodoroTick, setPomodoroTick] = useState(null)
  const [todayHours, setTodayHours] = useState(0)
  const [quickLog, setQuickLog] = useState(false)
  const [quickLinks, setQuickLinks] = useState([])

  const dragOrigin = useRef(null)

  const { settings, setSettings, loading: settingsLoading } = useUserSettings()

  // ───────── Supabase session + sincronização na nuvem (PC + telemóvel)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (data.session?.user) startCloudSync(data.session.user.id)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      if (s?.user) startCloudSync(s.user.id)
      else stopCloudSync()
    })

    return () => subscription.unsubscribe()
  }, [])

  // ───────── Retorno do OAuth por deep-link (Electron wsidn:// e iOS Capacitor)
  useEffect(() => {
    if (isElectron && window.electronAPI?.onAuthCallback) {
      window.electronAPI.onAuthCallback((url) => {
        try { supabase.auth.exchangeCodeForSession(url) } catch (e) { console.error(e) }
      })
    }
  }, [])

  // ───────── Apply theme
  useEffect(() => {
    if (!settings) return

    document.documentElement.setAttribute("data-theme", settings.theme || "light")
  }, [settings])

  // ───────── Electron drag window
  const onSidebarMouseDown = (e) => {
    if (!isElectron) return
    if (e.target.closest("button")) return

    dragOrigin.current = { x: e.screenX, y: e.screenY }
    setDragging(true)
  }

  useEffect(() => {
    if (!dragging || !isElectron) return

    const onMove = (e) => {
      const dx = e.screenX - dragOrigin.current.x
      const dy = e.screenY - dragOrigin.current.y

      dragOrigin.current = { x: e.screenX, y: e.screenY }

      window.electronAPI.moveWindow(dx, dy)
    }

    const onUp = () => setDragging(false)

    window.addEventListener("mousemove", onMove)
    window.addEventListener("mouseup", onUp)

    return () => {
      window.removeEventListener("mousemove", onMove)
      window.removeEventListener("mouseup", onUp)
    }
  }, [dragging])

  // ───────── Keyboard navigation + shortcuts
  const [cmdOpen, setCmdOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [pomodoroPickerOpen, setPomodoroPickerOpen] = useState(false)
  const scrollPositions = useRef({})

  useEffect(() => {
    const handle = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setCmdOpen(v => !v)
        return
      }
      if (e.key === 'Escape') {
        if (activeSubjectKey) { setActiveSubjectKey(null); return }
        setCmdOpen(false)
        setShortcutsOpen(false)
        return
      }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      // 1-9 navigation
      const map = { '1':'dashboard','2':'today','3':'schedule','4':'exams','5':'hours','6':'hours','7':'settings','8':'boards' }
      if (map[e.key]) { e.preventDefault(); setTab(map[e.key]); return }

      // S — iniciar Pomodoro (selecionar cadeira)
      if (e.key === 's' || e.key === 'S') { e.preventDefault(); setPomodoroPickerOpen(true); return }

      // ? — shortcuts sheet
      if (e.key === '?') { e.preventDefault(); setShortcutsOpen(v => !v); return }

      // D / U — scroll main content
      if (e.key === 'd' || e.key === 'D') { e.preventDefault(); document.querySelector('.main-content')?.scrollBy({ top: 80, behavior: 'smooth' }); return }
      if (e.key === 'u' || e.key === 'U') { e.preventDefault(); document.querySelector('.main-content')?.scrollBy({ top: -80, behavior: 'smooth' }); return }

      // Space — toggle Pomodoro
      if (e.key === ' ') {
        e.preventDefault()
        try {
          const state = readLSValue('pomodoro-timer-state', null)
          if (state) {
            const now = Date.now()
            let updated
            if (state.running) {
              const elapsed = state.savedAt ? Math.floor((now - state.savedAt) / 1000) : 0
              updated = state.isStopwatch
                ? { ...state, running: false, secondsElapsed: (state.secondsElapsed || 0) + elapsed, savedAt: now }
                : { ...state, running: false, secondsLeft: Math.max(0, (state.secondsLeft || 0) - elapsed), savedAt: now }
            } else {
              updated = { ...state, running: true, savedAt: now }
            }
            localStorage.setItem('pomodoro-timer-state', JSON.stringify(updated))
            window.dispatchEvent(new StorageEvent('storage', { key: 'pomodoro-timer-state', newValue: JSON.stringify(updated) }))
          } else {
            setTab('hours')
          }
        } catch {}
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [activeSubjectKey])

  // ───────── Clear subject detail view on tab change
  useEffect(() => { setActiveSubjectKey(null) }, [tab])

  // ───────── Scroll position preservation
  useEffect(() => {
    const el = document.querySelector('.main-content')
    if (!el) return
    const saved = scrollPositions.current[tab]
    if (saved != null) requestAnimationFrame(() => { const e = document.querySelector('.main-content'); if (e) e.scrollTop = saved })
    const onScroll = () => { scrollPositions.current[tab] = document.querySelector('.main-content')?.scrollTop || 0 }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [tab])

  // ───────── Broadcast channel listeners
  useEffect(() => {
    const channel = new BroadcastChannel('pomodoro-sync')
    channel.onmessage = (event) => {
      if (event.data.type === 'FOCUS_APP') {
        if (window.electronAPI?.focusMainWindow) {
          window.electronAPI.focusMainWindow()
        }
      }
    }
    return () => channel.close()
  }, [])

  // ───────── Pomodoro sidebar ticker + today hours + deep work
  useEffect(() => {
    function readTodayHours() {
      try {
        const sessions = readLSArray('study-sessions')
        const todayStr = new Date().toDateString()
        return parseFloat(sessions.filter(s => s.date === todayStr).reduce((a, b) => a + (b.hours || 0), 0).toFixed(1))
      } catch { return 0 }
    }
    const interval = setInterval(() => {
      try {
        const raw = readLSValue('pomodoro-timer-state', null)
        if (raw?.running) {
          const elapsed = raw.savedAt ? Math.floor((Date.now() - raw.savedAt) / 1000) : 0
          const live = raw.isStopwatch
            ? { ...raw, secondsElapsed: (raw.secondsElapsed || 0) + elapsed }
            : { ...raw, secondsLeft: Math.max(0, (raw.secondsLeft || 0) - elapsed) }
          setPomodoroTick(live)
        } else {
          setPomodoroTick(null)
        }
      } catch { setPomodoroTick(null) }
      setTodayHours(readTodayHours())
    }, 1000)
    setTodayHours(readTodayHours())
    return () => clearInterval(interval)
  }, [])

  // ───────── Notification system (all types in one interval)
  useEffect(() => {
    if (typeof Notification === 'undefined') return
    if (Notification.permission === 'denied') return

    // ── Helpers ──────────────────────────────────────────────────────────────
    function getNotifSettings() {
      try {
        const s = readLSObject('user-settings')
        return { n: {
          morningReminder: true, deadlines: true, endOfDay: true,
          morningTime: '08:00', deadlinesTime: '09:00', endOfDayTime: '20:00',
          ...s.notifications,
        } }
      } catch {
        return { n: { morningReminder: true, deadlines: true, endOfDay: true, morningTime: '08:00', deadlinesTime: '09:00', endOfDayTime: '20:00' } }
      }
    }

    function getTodayStats() {
      try {
        const sessions = readLSArray('study-sessions')
        const todayStr = new Date().toDateString()
        const hours = parseFloat(sessions.filter(s => s.date === todayStr).reduce((a, b) => a + (b.hours || 0), 0).toFixed(2))
        const days = new Set(sessions.map(s => s.date))
        if (hours > 0) days.add(todayStr)
        let streak = 0
        const d = new Date(); d.setHours(0, 0, 0, 0)
        if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1)
        while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1) }
        return { hours, streak }
      } catch { return { hours: 0, streak: 0 } }
    }

    function notify(title, body) {
      try { new Notification(title, { body, silent: false }) } catch {}
    }

    function getWeeklyGoalTotal() {
      try {
        const weeklyTargets = readLSObject('weekly-targets')
        const perSubject = Object.values(weeklyTargets).reduce((a, b) => a + Number(b || 0), 0)
        if (perSubject > 0) return perSubject
        const s = readLSObject('user-settings')
        if (!s.hoursGoal) return 0
        const end = s.periodEnd ? new Date(s.periodEnd) : null
        const weeksLeft = end ? Math.max(1, (end - new Date()) / (7 * 86400000)) : 17
        return s.hoursGoal / weeksLeft
      } catch { return 0 }
    }

    // ── Study progress (hourly) ───────────────────────────────────────────────
    function checkStudyProgress(h, todayStr, { hours, streak }) {
      const lastKey = `study-notif-hour-${todayStr}`
      const lastHour = parseInt(localStorage.getItem(lastKey) ?? '-1', 10)
      if (h <= lastHour) return
      localStorage.setItem(lastKey, String(h))
      const fmt = hours === 0 ? '0' : Number.isInteger(hours) ? `${hours}` : hours.toFixed(1)
      let title, body
      if (hours === 0) {
        if (h < 11)      { title = '☀️ Bom dia!';            body = 'Ainda não estudaste hoje. Que tal um Pomodoro para começar?' }
        else if (h < 15) { title = '📚 Ainda sem horas hoje'; body = 'Há tempo! Mesmo 30 minutos fazem diferença.' }
        else if (h < 19) { title = '⏰ Tarde de estudo?';     body = 'Ainda está a tempo de registar horas hoje!' }
        else             { title = '🌙 Como correu o dia?';   body = 'Não te esqueças de registar sessões manuais se estudaste offline.' }
      } else if (hours < 1) { title = `📖 ${fmt}h hoje`;              body = 'Bom começo! Mantém o ritmo.' }
      else if (hours < 2)   { title = `📚 ${fmt}h de estudo hoje`;    body = 'Estás a ir bem. Continua assim!' }
      else if (hours < 4)   { title = `⚡ ${fmt}h de produtividade`;  body = 'Excelente sessão de estudo! Mantém o foco.' }
      else if (hours < 6)   { title = `🔥 ${fmt}h hoje — óptimo!`;   body = 'Dia muito produtivo. Faz uma pausa quando precisares.' }
      else                   { title = `🏆 ${fmt}h hoje`;              body = 'Sessão épica! Mereces descansar um pouco.' }
      if (streak >= 3) body += ` 🔥 ${streak} dias seguidos!`
      notify(title, body)
    }

    // ── Exam notifications: countdown days + on the day itself ───────────────
    const EXAM_TYPES = { includes: t => getAssessmentTypeNames().includes(t) }
    function checkExams(todayStr) {
      const key = `exam-notified-${todayStr}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      try {
        const closedNames = new Set((readLSObject('user-settings').subjects || []).filter(s => s.closed).map(s => s.name))
        const exams = readLSArray('exams').filter(e => !closedNames.has(e.subject))
        const today = new Date(); today.setHours(0, 0, 0, 0)
        exams.forEach(exam => {
          if (!exam.date) return
          const d = new Date(exam.date + 'T12:00:00')
          const days = Math.round((d - today) / 86400000)
          if (EXAM_TYPES.includes(exam.type)) {
            if (days === 0) notify(`🎯 Hoje tens ${exam.type}!`, `${exam.subject} — bom trabalho, vai confiante!`)
            else if ([1, 3, 7].includes(days)) notify(`📅 ${exam.subject}`, days === 1 ? `Amanhã tens ${exam.type}!` : `${exam.type} daqui a ${days} dias`)
          } else if (exam.type === 'Apresentação') {
            if (days === 0) notify(`🎤 Hoje tens apresentação!`, `${exam.subject} — boa sorte!`)
            else if (days === 1) notify(`🎤 ${exam.subject}`, `Amanhã tens apresentação!`)
          }
        })
      } catch {}
    }

    // ── Long break after 4 pomodoros ────────────────────────────────────────
    function checkLongBreak(todayStr) {
      try {
        const sessions = readLSArray('study-sessions')
        const today = new Date().toDateString()
        const key = `long-break-notif-count-${todayStr}`
        const lastCount = parseInt(localStorage.getItem(key) || '0', 10)
        const pomosToday = sessions.filter(s => s.date === today && (s.notes?.startsWith('Pomodoro') || s._pomodoroAutoSaved !== undefined)).length
        // notify each time the count crosses a multiple of 4
        const newMultiple = Math.floor(pomosToday / 4)
        const oldMultiple = Math.floor(lastCount / 4)
        if (newMultiple > oldMultiple && pomosToday >= 4) {
          localStorage.setItem(key, String(pomosToday))
          notify('☕ Pausa longa!', `Fizeste ${pomosToday} Pomodoros hoje. Mereces uma pausa de 20–30 minutos!`)
        } else {
          localStorage.setItem(key, String(pomosToday))
        }
      } catch {}
    }

    // ── Long session (3h+ today without 30min gap) ───────────────────────────
    function checkLongSession(todayStr) {
      try {
        const sessions = readLSArray('study-sessions')
        const today = new Date().toDateString()
        const todaySessions = sessions.filter(s => s.date === today && s.startTime)
          .sort((a, b) => a.startTime - b.startTime)
        if (todaySessions.length === 0) return
        // Check if last session ended more than 30 min ago and total hours >= 3
        const lastEnd = todaySessions[todaySessions.length - 1].startTime + (todaySessions[todaySessions.length - 1].hours || 0) * 3600000
        const gapMins = (Date.now() - lastEnd) / 60000
        const totalH = todaySessions.reduce((a, b) => a + (b.hours || 0), 0)
        const key = `long-session-notif-${todayStr}-${Math.floor(totalH)}`
        if (totalH >= 3 && gapMins < 60 && !localStorage.getItem(key)) {
          localStorage.setItem(key, '1')
          notify('🧠 Sessão longa!', `Já estudaste ${totalH.toFixed(1)}h hoje. Faz uma pausa de pelo menos 20 minutos!`)
        }
      } catch {}
    }

    // ── Morning reminder (at wake hour) ─────────────────────────────────────
    function checkMorningReminder(h, todayStr) {
      const key = `morning-reminder-${todayStr}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      try {
        const closedNames = new Set((readLSObject('user-settings').subjects || []).filter(s => s.closed).map(s => s.name))
        const exams = readLSArray('exams').filter(e => !closedNames.has(e.subject))
        const today = new Date(); today.setHours(0, 0, 0, 0)
        const soon = exams
          .filter(e => { if (!e.date) return false; const d = new Date(e.date + 'T12:00:00'); const days = Math.round((d - today) / 86400000); return days >= 0 && days <= 3 })
          .sort((a, b) => new Date(a.date) - new Date(b.date))
        if (soon.length > 0) {
          const next = soon[0]
          const days = Math.round((new Date(next.date + 'T12:00:00') - today) / 86400000)
          notify('🌅 Bom dia!', days === 0 ? `Hoje é dia de ${next.type} de ${next.subject}! Vai confiante!` : `${next.type} de ${next.subject} amanhã — foca-te hoje!`)
        } else {
          const msgs = ['Começa com calma — um Pomodoro de cada vez.', 'Mantém o ritmo! Cada sessão conta.', 'Novo dia, nova oportunidade de aprender.']
          notify('🌅 Bom dia!', msgs[new Date().getDay() % msgs.length])
        }
      } catch {}
    }

    function checkDeadlineReminder(todayStr) {
      const key = `deadlines-reminder-${todayStr}`
      if (localStorage.getItem(key)) return
      const today = new Date(); today.setHours(0, 0, 0, 0)
      const settings = readLSObject('user-settings')
      const closedNames = new Set((settings.subjects || []).filter(subject => subject.closed).map(subject => subject.name))
      const upcoming = readLSArray('exams')
        .filter(item => item.date && !closedNames.has(item.subject))
        .map(item => ({ ...item, days: Math.round((new Date(`${item.date}T12:00:00`) - today) / 86400000) }))
        .filter(item => item.days >= 0 && item.days <= 7)
        .sort((a, b) => a.days - b.days)
      if (upcoming.length === 0) return
      localStorage.setItem(key, '1')
      const next = upcoming[0]
      const when = next.days === 0 ? 'hoje' : next.days === 1 ? 'amanhã' : `daqui a ${next.days} dias`
      notify(`📅 Prazo ${when}`, `${next.type || 'Evento'} de ${next.subject}${upcoming.length > 1 ? ` · mais ${upcoming.length - 1} prazo${upcoming.length === 2 ? '' : 's'} esta semana` : ''}`)
    }

    function checkEndOfDay(todayStr, hours) {
      const key = `end-of-day-reminder-${todayStr}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      notify('🌙 Fim do dia', hours > 0
        ? `Registaste ${hours.toFixed(1)}h de estudo hoje. Está na hora de descansar.`
        : 'Ainda não há sessões registadas hoje. Podes registar o que estudaste ou fechar o dia.')
    }

    // ── Daily goal reached ──────────────────────────────────────────────────
    function checkDailyGoalReached(todayStr, { hours }) {
      const key = `daily-goal-reached-${todayStr}`
      if (localStorage.getItem(key)) return
      try {
        const weeklyTotal = getWeeklyGoalTotal()
        const total = weeklyTotal / 7
        if (total <= 0 || hours < total) return
        localStorage.setItem(key, '1')
        notify('🎯 Meta do dia atingida!', `Estudaste ${hours.toFixed(1)}h hoje — objetivo cumprido! Mereces descansar.`)
      } catch {}
    }

    // ── Neglected subject (once per day, 9–12h) ─────────────────────────────
    function checkNeglectedSubject(h, todayStr) {
      if (h < 9 || h > 12) return
      const key = `neglected-subject-${todayStr}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      try {
        const sessions = readLSArray('study-sessions')
        const s = readLSObject('user-settings')
        const today = new Date(); today.setHours(0, 0, 0, 0)
        const neglected = (s.subjects || []).filter(sub => !sub.closed).find(sub => {
          const last = sessions.filter(ses => ses.subject === sub.name || ses.subject === sub.key).sort((a, b) => new Date(b.date) - new Date(a.date))[0]
          if (!last) return false
          return Math.round((today - new Date(last.date)) / 86400000) >= 5
        })
        if (neglected) notify(`📚 Já não estudas ${neglected.name}`, `Há 5+ dias sem sessões de ${neglected.name}. Que tal dar-lhe atenção hoje?`)
      } catch {}
    }

    // ── Mid-week goal check (Wednesday noon) ────────────────────────────────
    function checkMidWeekGoal(h, todayStr) {
      if (new Date().getDay() !== 3 || h !== 12) return
      const key = `midweek-check-${todayStr}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, '1')
      try {
        const weeklyTarget = getWeeklyGoalTotal()
        if (weeklyTarget <= 0) return
        const sessions = readLSArray('study-sessions')
        const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - monday.getDay() + 1)
        const weekHours = sessions.filter(s => new Date(s.date) >= monday).reduce((a, b) => a + (b.hours || 0), 0)
        const pct = Math.round((weekHours / weeklyTarget) * 100)
        if (pct < 40) notify('📊 Meio da semana', `Só ${weekHours.toFixed(1)}h das ${weeklyTarget.toFixed(0)}h previstas (${pct}%). Ainda dá para recuperar!`)
        else if (pct >= 60) notify('📊 Meio da semana', `${weekHours.toFixed(1)}h estudadas — ${pct}% da meta semanal. Continua assim!`)
      } catch {}
    }

    // ── Main check loop ──────────────────────────────────────────────────────
    function checkAll() {
      const now = new Date()
      const todayStr = now.toDateString()
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      const { n } = getNotifSettings()
      const stats = getTodayStats()
      if (n.morningReminder && hhmm === n.morningTime) checkMorningReminder(now.getHours(), todayStr)
      if (n.deadlines && hhmm === n.deadlinesTime) checkDeadlineReminder(todayStr)
      if (n.endOfDay && hhmm === n.endOfDayTime) checkEndOfDay(todayStr, stats.hours)
    }

    let interval
    function setup() {
      checkAll()
      interval = setInterval(checkAll, 60 * 1000)
    }

    if (Notification.permission === 'granted') {
      setup()
    } else {
      Notification.requestPermission().then(p => { if (p === 'granted') setup() })
    }

    return () => clearInterval(interval)
  }, [])

  // ───────── Widget ↔ task list sync (always active, regardless of page)
  useEffect(() => {
    if (!window.electronAPI) return
    let lastExportLogKey = null
    let lastQueueLogKey = null

    function buildWidgetData() {
      try {
        const s = readLSObject('user-settings')
        const today = new Date(); today.setHours(0, 0, 0, 0)
        const todayStr = today.toDateString()
        const todayISO = today.toISOString().split('T')[0]
        const todayDone = readLSObject(`tasks-${todayStr}`)
        const extraTasks = readLSArray('extra-tasks')
        const subjectsMap = getSubjectsMap()
        const taskGroups = getTasksForDay(today.getDay())
        const todayDow = today.getDay()
        const allTasks = [
          ...taskGroups.flatMap(g => g.tasks.map(t => ({
            id: t.id, label: t.label, subjectKey: g.subjectKey,
            subjectName: subjectsMap[g.subjectKey]?.name || g.subjectKey,
            subjectColor: subjectsMap[g.subjectKey]?.color || '#e5e7eb',
            subjectEmoji: subjectsMap[g.subjectKey]?.emoji || '📚',
            done: !!todayDone[t.id], isExtra: false,
          }))),
          ...extraTasks
            .filter(t => {
              if (t.recurrence === 'daily') return true
              if (t.recurrence === 'weekly') return t.createdDow === todayDow
              const eff = t.createdDate || (() => {
                try { const ts = parseInt(t.id.replace('extra-', ''), 10); return !isNaN(ts) && ts > 1e12 ? new Date(ts).toDateString() : null } catch { return null }
              })()
              return eff ? eff === todayStr : true
            })
            .map(t => ({ id: t.id, label: t.label, subjectKey: null, subjectName: 'Extra', subjectColor: '#e5e7eb', subjectEmoji: '📌', done: !!todayDone[t.id], isExtra: true })),
        ]
        const closedNames = new Set((s.subjects || []).filter(sub => sub.closed).map(sub => sub.name))
        const rawExams = readLSArray('exams').filter(e => !closedNames.has(e.subject))
        const subsByName = Object.fromEntries((s.subjects || []).map(sub => [sub.name, sub]))
        const upcomingExams = rawExams
          .filter(e => e.date >= todayISO && e.actualGrade == null)
          .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3)
          .map(e => { const sub = subsByName[e.subject] || {}; const days = Math.round((new Date(e.date + 'T12:00:00') - today) / 86400000); return { subject: e.subject, type: e.type || 'Exame', date: e.date, days, color: sub.color || '#e5e7eb', emoji: sub.emoji || '📝' } })
        const sessions = readLSArray('study-sessions')
        const todayHours = parseFloat(sessions.filter(s => s.date === todayStr).reduce((sum, s) => sum + (parseFloat(s.hours) || 0), 0).toFixed(1))
        return { date: todayStr, tasks: allTasks, doneCount: allTasks.filter(t => t.done).length, totalCount: allTasks.length, upcomingExams, todayHours }
      } catch { return null }
    }

    // Widget → app: process done-queue, write to localStorage, notify DailyView
    const processQueue = async () => {
      console.log('[WidgetSync] processQueue() chamado')
      const queue = await window.electronAPI.readDoneQueue().catch(() => [])
      const queueLogKey = JSON.stringify(queue || [])
      if (queueLogKey !== lastQueueLogKey) {
        console.log('[WidgetSync] Queue lida da widget:', queue)
        lastQueueLogKey = queueLogKey
      }
      if (!queue?.length) return
      const todayDate = new Date()
      const today = todayDate.toDateString()
      const sameDay = (raw) => {
        if (!raw) return false
        if (raw === today) return true
        const parsed = new Date(raw)
        return !Number.isNaN(parsed.getTime()) && parsed.toDateString() === today
      }
      let ids = queue.filter(e => sameDay(e.date)).map(e => e.id)
      if (!ids.length) ids = queue.map(e => e.id).filter(Boolean)
      console.log('[WidgetSync] IDs da queue para hoje:', ids)
      if (!ids.length) {
        console.log('[WidgetSync] Queue sem IDs validos, a limpar')
        await window.electronAPI.clearDoneQueue().catch(() => {})
        return
      }
      const key = `tasks-${today}`
      try {
        const existing = readLSObject(key)
        ids.forEach(id => { existing[id] = true })
        localStorage.setItem(key, JSON.stringify(existing))
        console.log('[WidgetSync] localStorage atualizado a partir da widget:', key, existing)
        window.dispatchEvent(new StorageEvent('storage', { key, newValue: JSON.stringify(existing) }))
        window.dispatchEvent(new CustomEvent('wsidnext-tasks-updated', {
          detail: { key, tasks: existing },
        }))
      } catch {}
      await window.electronAPI.clearDoneQueue().catch(() => {})
      // Export updated data to widget immediately
      const data = buildWidgetData()
      if (data) {
        console.log('[WidgetSync] Re-export after queue:', {
          date: data.date,
          totalCount: data.totalCount,
          doneCount: data.doneCount,
        })
        window.electronAPI.exportWidgetData(data).catch(() => {})
      }
    }

    // App → widget: export periodically (catches changes on any page)
    const exportWidget = () => {
      const data = buildWidgetData()
      if (data) {
        const exportLogKey = JSON.stringify({
          date: data.date,
          totalCount: data.totalCount,
          doneCount: data.doneCount,
        })
        if (exportLogKey !== lastExportLogKey) {
          console.log('[WidgetSync] Export app -> widget:', {
            date: data.date,
            totalCount: data.totalCount,
            doneCount: data.doneCount,
          })
          lastExportLogKey = exportLogKey
        }
        window.electronAPI.exportWidgetData(data).catch(() => {})
      }
    }

    processQueue()
    exportWidget()
    console.log('[WidgetSync] Listener onDoneQueueChanged registado')
    window.electronAPI.onDoneQueueChanged(processQueue)

    const exportInterval = setInterval(exportWidget, 5_000)

    // Polling da queue a cada 8s como fallback — apanha escritas que o fs.watch
    // possa ter perdido (ex: substituição atómica em algumas versões do macOS)
    const queueInterval = setInterval(processQueue, 8_000)

    return () => {
      window.electronAPI.offDoneQueueChanged(processQueue)
      clearInterval(exportInterval)
      clearInterval(queueInterval)
    }
  }, [])

  // ───────── Quick links (sidebar footer)
  useEffect(() => {
    const load = () => {
      try { setQuickLinks(readLSArray('quick-links')) } catch {}
    }
    load()
    window.addEventListener('storage', load)
    return () => window.removeEventListener('storage', load)
  }, [])

  // ───────── Logout
  const signOut = async () => {
    await supabase.auth.signOut()
    setSession(null)
  }

  const handleOnboardingComplete = (data) => {
    setSettings((prev) => ({ ...prev, ...data }))
  }

  // ───────── Loading state
  if (session === undefined || settingsLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)', gap: 16 }}>
        <div style={{ width: 36, height: 36, borderRadius: '50%', border: '3px solid var(--gray-100)', borderTopColor: 'var(--rose-400)', animation: 'spin 0.7s linear infinite' }} />
        <p style={{ color: 'var(--gray-400)', fontWeight: 600, fontSize: 'var(--t-caption)' }}>A carregar...</p>
      </div>
    )
  }

  // ───────── Login (web only)
  if (!isElectron && !session) return <LoginPage onSkip={() => setSession({})} />

  // ───────── Onboarding
  if (settings && !settings.onboardingDone) {
    return <Onboarding onComplete={handleOnboardingComplete} />
  }

  return (
    <div className="app-shell">
      {cmdOpen && (
        <CommandPalette
          onClose={() => setCmdOpen(false)}
          onNavigate={(id) => { setTab(id); setCmdOpen(false) }}
        />
      )}
      {shortcutsOpen && (
        <ShortcutsModal onClose={() => setShortcutsOpen(false)} />
      )}
      {quickLog && (
        <QuickLogModal onClose={() => setQuickLog(false)} settings={settings} />
      )}
      {pomodoroPickerOpen && (
        <PomodoroSubjectPicker
          subjects={(settings?.subjects || []).filter(s => !s.closed)}
          onClose={() => setPomodoroPickerOpen(false)}
          onSelect={s => {
            localStorage.setItem('pomodoro-prefill', JSON.stringify({ subjectKey: s.key, title: s.name }))
            setTab('hours')
            setPomodoroPickerOpen(false)
          }}
        />
      )}
      <aside
        className="sidebar"
        onMouseDown={onSidebarMouseDown}
        style={{ cursor: dragging ? "grabbing" : "grab", width: settings?.sidebarCompact ? 64 : undefined }}
      >
        <div className="drag-region" />

        <div className={`sidebar-top ${settings?.sidebarCompact ? 'is-compact' : ''}`}>
          {!settings?.sidebarCompact && (
            <div className="sidebar-brand">
              <p className="sidebar-brand-name">what next?</p>
            </div>
          )}
          <button
            className="sidebar-capture"
            onClick={() => setQuickLog(true)}
            title="Registar sessão de estudo"
            aria-label="Registar sessão de estudo"
          >
            <Plus size={15} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar-nav">
          {TABS.map((t, i) => (
            <Fragment key={t.id}>
            {(i === 0 || TABS[i - 1].section !== t.section) && !settings?.sidebarCompact && (
              <p className="sidebar-section">{t.section}</p>
            )}
            <button
              className={`nav-btn ${tab === t.id ? "active" : ""}`}
              onClick={() => setTab(t.id)}
              title={settings?.sidebarCompact ? t.label : undefined}
              style={settings?.sidebarCompact ? { justifyContent: 'center', padding: '10px 0' } : undefined}
            >
              <span className="nav-icon"><t.icon size={17} strokeWidth={1.8} /></span>
              {!settings?.sidebarCompact && t.label}
            </button>
            </Fragment>
          ))}
        </nav>

        {pomodoroTick && (() => {
          const isStopwatch = pomodoroTick.isStopwatch
          const secs = isStopwatch ? pomodoroTick.secondsElapsed : pomodoroTick.secondsLeft
          const mm = String(Math.floor(secs / 60)).padStart(2, '0')
          const ss = String(secs % 60).padStart(2, '0')
          return (
            <button
              onClick={() => setTab('hours')}
              style={{
                margin: '8px 10px', padding: '8px 12px',
                background: 'var(--accent-50)', border: '1.5px solid var(--rose-300)',
                borderRadius: 'var(--r)', cursor: 'pointer', fontFamily: 'inherit',
                display: 'flex', alignItems: 'center', gap: 8, width: 'calc(100% - 20px)',
              }}
            >
              <span style={{ fontSize: '1rem' }}>🍅</span>
              {!settings?.sidebarCompact && (
                <div style={{ textAlign: 'left' }}>
                  <p style={{ fontSize: 'var(--t-caption)', fontWeight: 800, color: 'var(--rose-400)', margin: 0, letterSpacing: -0.5 }}>
                    {mm}:{ss}
                  </p>
                  <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0, fontWeight: 600 }}>
                    {isStopwatch ? 'A contar' : 'Pomodoro a correr'}
                  </p>
                </div>
              )}
            </button>
          )
        })()}

        {todayHours > 0 && !settings?.sidebarCompact && (
          <button
            onClick={() => setTab('hours')}
            style={{
              margin: '4px 10px', padding: '8px 12px',
              background: 'var(--pink-50)', border: '1.5px solid var(--pink-100)',
              borderRadius: 'var(--r)', cursor: 'pointer', fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', gap: 8, width: 'calc(100% - 20px)',
            }}
          >
            <Timer size={16} strokeWidth={1.5} style={{ color: 'var(--purple-dark)', flexShrink: 0 }} />
            <div style={{ textAlign: 'left' }}>
              <p style={{ fontSize: 'var(--t-caption)', fontWeight: 800, color: 'var(--purple-dark)', margin: 0 }}>
                {todayHours}h hoje
              </p>
              <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0, fontWeight: 600 }}>
                horas estudadas
              </p>
            </div>
          </button>
        )}

        {quickLinks.length > 0 && !settings?.sidebarCompact && (
          <div style={{ margin: '4px 10px 0', borderTop: '1px solid var(--gray-100)', paddingTop: 8 }}>
            <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-400)', margin: '0 0 4px 2px', letterSpacing: '0.04em' }}>Links</p>
            {quickLinks.map((link, i) => (
              <a
                key={i}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: 'flex', alignItems: 'center', gap: 7,
                  padding: '5px 8px', borderRadius: 7, marginBottom: 2,
                  color: 'var(--gray-600)', fontSize: 'var(--t-caption)', fontWeight: 600,
                  textDecoration: 'none', transition: 'background 0.12s',
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--gray-50)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
              >
                <span style={{ fontSize: '0.9rem', flexShrink: 0 }}>{link.emoji || '🔗'}</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link.label}</span>
              </a>
            ))}
          </div>
        )}

        <div
          style={{
            marginTop: "auto",
            paddingTop: 12,
            borderTop: "1px solid var(--gray-100)",
          }}
        >
          <p
            style={{
              fontSize: "var(--t-caption)",
              color: "var(--gray-400)",
              marginBottom: 6,
              fontWeight: 600,
              
              letterSpacing: 0.4,
              padding: "0 10px",
            }}
          >
            {settings?.name || session?.user?.email || ''}
          </p>

          <button
            className="nav-btn"
            onClick={() => setSettings(s => ({ ...s, sidebarCompact: !s.sidebarCompact }))}
            style={{ color: "var(--gray-400)", fontSize: "var(--t-caption)" }}
            title={settings?.sidebarCompact ? 'Expandir sidebar' : 'Compactar sidebar'}
          >
            {settings?.sidebarCompact
              ? <ChevronRight size={16} strokeWidth={1.5} style={{ flexShrink: 0 }} />
              : <ChevronLeft  size={16} strokeWidth={1.5} style={{ flexShrink: 0 }} />}
            {!settings?.sidebarCompact && 'Compactar'}
          </button>
          {!isElectron && (
            <button
              className="nav-btn"
              onClick={signOut}
              style={{ color: "var(--gray-400)", fontSize: "var(--t-caption)" }}
              title="Sair"
            >
              <LogOut size={16} strokeWidth={1.5} style={{ flexShrink: 0 }} />
              {!settings?.sidebarCompact && 'Sair'}
            </button>
          )}
          {!settings?.sidebarCompact && (
            <button
              onClick={() => setShortcutsOpen(true)}
              style={{
                margin: '6px 10px 2px', padding: '5px 10px',
                background: 'none', border: 'none', cursor: 'pointer',
                fontFamily: 'inherit', textAlign: 'center', width: 'calc(100% - 20px)',
              }}
            >
              <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-300)', fontWeight: 600 }}>
                Pressiona <kbd style={{ fontFamily: 'monospace', fontSize: '0.65rem', fontWeight: 700, background: 'var(--gray-100)', border: '1px solid var(--gray-200)', borderRadius: 4, padding: '1px 5px', color: 'var(--gray-500)' }}>?</kbd> para atalhos
              </span>
            </button>
          )}
        </div>
      </aside>

      <main className={`main-content fade-in${tab === 'settings' ? ' settings-open' : ''}`} key={tab}>
        <ErrorBoundary key={tab}>
          <Suspense fallback={
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200 }}>
              <div style={{ width: 28, height: 28, borderRadius: '50%', border: '3px solid var(--gray-100)', borderTopColor: 'var(--rose-400)', animation: 'spin 0.7s linear infinite' }} />
            </div>
          }>
            <>
              {activeSubjectKey ? (
                <CadeiraPage
                  subjectKey={activeSubjectKey}
                  settings={settings}
                  setSettings={setSettings}
                  onBack={() => setActiveSubjectKey(null)}
                  onNavigate={setTab}
                />
              ) : (
                <>
                  {tab === "dashboard" && <Dashboard onNavigate={setTab} settings={settings} onOpenCadeira={setActiveSubjectKey} />}
                  {tab === "today" && <DailyView settings={settings} />}
                  {tab === "schedule" && (
                    <SchedulePage
                      settings={settings}
                      setSettings={setSettings}
                      onNavigate={setTab}
                      onStartPomodoro={({ subjectKey, title }) => {
                        localStorage.setItem('pomodoro-prefill', JSON.stringify({ subjectKey, title }))
                      }}
                    />
                  )}
                  {tab === "exams" && <ExamsView settings={settings} />}
                  {tab === "hours" && <BalancoPage settings={settings} onOpenCadeira={setActiveSubjectKey} />}
                  {tab === "stats" && <BalancoPage settings={settings} onOpenCadeira={setActiveSubjectKey} />}
                  {tab === "settings" && <SettingsPage settings={settings} setSettings={setSettings} />}
                  {tab === "boards" && <BoardsPage settings={settings} />}
                  {tab === "future" && <FutureReviewPage />}
                </>
              )}
            </>
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Barra de navegação flutuante — só telemóvel */}
      <nav className="mobile-nav">
        {TABS.map(t => (
          <button
            key={t.id}
            className={`mobile-nav-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            <span className="mobile-nav-icon"><t.icon size={17} strokeWidth={1.8} /></span>
            <span className="mobile-nav-label">{TABS.find(x => x.id === t.id)?.label || t.label || t.id}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}
