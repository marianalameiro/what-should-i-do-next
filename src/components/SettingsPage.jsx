import DeadlineTypesEditor from './DeadlineTypesEditor'
import { useEffect, useState } from 'react'
import { Plus, Trash2, ArchiveRestore } from 'lucide-react'
import { smartEmoji } from './CalendarEmoji'
import GradesPanel from './GradesPanel'
import WeeklyReviewSettings from './WeeklyReviewSettings'
import { getSubjectLabel } from '../utils/subjectLabels'
import { getCloudSyncStatus, retryCloudSync, syncRestoredKeys } from '../lib/cloudSync'

const COLORS = [
  { color: '#a8c2d8', textColor: '#2e4b66' },
  { color: '#b8c9b3', textColor: '#36503a' },
  { color: '#e1c49a', textColor: '#684c25' },
  { color: '#c2bbd4', textColor: '#514865' },
  { color: '#d4aaa0', textColor: '#65423b' },
  { color: '#a8c9c4', textColor: '#2f5853' },
  { color: '#c8cbc5', textColor: '#464a44' },
  { color: '#ded2a6', textColor: '#625520' },
]
const EMOJIS   = ['📚','🧠','🧬','📐','🎨','💻','🔬','📝','🎯','🌍','💡','🎵','⚡','🌱','🏛️','🔭']
const DAY_NAMES = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']
const DAY_LABELS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']
const PROFILE_TYPES = [
  { id: 'student', label: 'Estudante', terms: ['Cadeira', 'Cadeiras'] },
  { id: 'professional', label: 'Profissional', terms: ['Área', 'Áreas'] },
  { id: 'self_taught', label: 'Autodidata', terms: ['Tema', 'Temas'] },
]

const BACKUP_STATIC_KEYS = [
  'study-sessions', 'exams', 'projects-v2', 'diary-entries',
  'weekly-reviews', 'weekly-review-questions', 'subject-targets', 'user-settings',
  'calendar-events', 'extra-tasks', 'eisenhower-overrides', 'task-tags',
  'energy-levels', 'gcal-events', 'topics', 'topic-reviews', 'quiz-log', 'error-notebook', 'boards',
  'exam-schedule', 'household-tasks', 'weekly-targets', 'show-matrix', 'quick-links', 'schedule-blocks',
  'daily-study-targets', 'subject-ects', 'old-grades', 'weekly-plans', 'archived-semesters', 'inbox',
]
const BACKUP_ARRAY_KEYS = [
  'study-sessions', 'exams', 'extra-tasks', 'diary-entries', 'weekly-reviews', 'weekly-plans',
  'projects-v2', 'calendar-events', 'gcal-events', 'quick-links', 'topic-reviews',
  'quiz-log', 'error-notebook', 'boards', 'inbox', 'household-tasks', 'old-grades', 'archived-semesters',
]
const BACKUP_OBJECT_KEYS = [
  'subject-targets', 'eisenhower-overrides', 'task-tags', 'energy-levels', 'topics', 'user-settings',
  'weekly-review-questions', 'subject-ects', 'weekly-targets', 'exam-schedule',
  'daily-study-targets', 'schedule-blocks',
]

function isBackupKey(key) {
  return BACKUP_STATIC_KEYS.includes(key) || key.startsWith('schedule-blocks-') ||
    key.startsWith('tasks-') || key.startsWith('schedule-done-') || key.startsWith('schedule-snoozed-')
}

function collectBackupData() {
  const data = {}
  BACKUP_STATIC_KEYS.forEach(key => {
    const raw = localStorage.getItem(key)
    if (raw !== null) {
      try { data[key] = JSON.parse(raw) } catch { data[key] = raw }
    }
  })
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !isBackupKey(key) || Object.prototype.hasOwnProperty.call(data, key)) continue
    try { data[key] = JSON.parse(localStorage.getItem(key)) } catch {}
  }
  return data
}

function downloadBackupData(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function validateBackupData(data) {
  if (typeof data !== 'object' || Array.isArray(data) || data === null) {
    return ['O ficheiro deve conter um objeto JSON.']
  }
  const errors = []
  BACKUP_ARRAY_KEYS.forEach(key => {
    if (data[key] !== undefined && !Array.isArray(data[key])) errors.push(`"${key}" deve ser uma lista`)
  })
  BACKUP_OBJECT_KEYS.forEach(key => {
    const value = data[key]
    if (value !== undefined && (typeof value !== 'object' || Array.isArray(value) || value === null)) {
      errors.push(`"${key}" deve ser um objeto`)
    }
  })
  if (Array.isArray(data['study-sessions'])) {
    const invalid = data['study-sessions'].filter(session => typeof session !== 'object' || session === null || typeof session.hours !== 'number')
    if (invalid.length) errors.push(`${invalid.length} sessões inválidas em "study-sessions"`)
  }
  return errors
}

const SECTIONS = [
  { id: 'perfil',       label: 'Perfil',        emoji: '👤' },
  { id: 'cadeiras',     label: 'Cadeiras',      emoji: '📚' },
  { id: 'notas',        label: 'Notas',         emoji: '📊' },
  { id: 'preferencias', label: 'Preferências',  emoji: '✨' },
]

export default function SettingsPage({ settings, setSettings }) {
  const [section, setSection]         = useState('perfil')
  const [showSubjectForm, setShowSubjectForm] = useState(false)
  const [editingSubject, setEditingSubject]   = useState(null)
  const [newSubject, setNewSubject]    = useState({ name: '', emoji: '📚', color: COLORS[0].color, textColor: COLORS[0].textColor, methods: '' })
  const [archivedSemesters, setArchivedSemesters] = useState(() => {
    try { return JSON.parse(localStorage.getItem('archived-semesters') || '[]') } catch { return [] }
  })
  const [syncStatus, setSyncStatus] = useState(getCloudSyncStatus)
  const [retryingSync, setRetryingSync] = useState(false)
  const [pendingImport, setPendingImport] = useState(null)
  const [importError, setImportError] = useState('')
  const [importing, setImporting] = useState(false)

  const update = (key, val) => setSettings(p => ({ ...p, [key]: val }))
  const updateWeeklyLimit = (subjectKey, value) => {
    const limits = { ...(settings.weeklyAreaHours || {}) }
    if (value === '') delete limits[subjectKey]
    else limits[subjectKey] = Number(value)
    update('weeklyAreaHours', limits)
  }

  useEffect(() => {
    const updateStatus = event => setSyncStatus(event.detail || getCloudSyncStatus())
    window.addEventListener('cloud-sync-status', updateStatus)
    return () => window.removeEventListener('cloud-sync-status', updateStatus)
  }, [])

  const updateUserType = (type) => {
    const currentIsDefault = PROFILE_TYPES.some(profile =>
      profile.terms[0] === settings.subjectLabel && profile.terms[1] === settings.subjectLabelPlural)
    const profile = PROFILE_TYPES.find(item => item.id === type)
    if (!profile) return
    setSettings(previous => ({
      ...previous,
      userType: type,
      ...(currentIsDefault ? { subjectLabel: profile.terms[0], subjectLabelPlural: profile.terms[1] } : {}),
    }))
  }

  const handleArchiveSemester = () => {
    try {
      const sessions = JSON.parse(localStorage.getItem('study-sessions') || '[]')
      const name = settings?.periodStart
        ? `${settings.periodStart} – ${settings.periodEnd || new Date().toISOString().split('T')[0]}`
        : new Date().toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' })
      const totalHours = parseFloat(sessions.reduce((a, b) => a + (b.hours || 0), 0).toFixed(1))
      const bySubject = {}
      sessions.forEach(s => { bySubject[s.subject] = parseFloat(((bySubject[s.subject] || 0) + (s.hours || 0)).toFixed(1)) })
      const archive = { id: Date.now(), name, archivedAt: new Date().toISOString(), periodStart: settings?.periodStart, periodEnd: settings?.periodEnd, totalHours, bySubject, sessionCount: sessions.length }
      const updated = [archive, ...archivedSemesters].slice(0, 10)
      localStorage.setItem('archived-semesters', JSON.stringify(updated))
      setArchivedSemesters(updated)
    } catch {}
  }

  const addSubject = () => {
    if (!newSubject.name.trim()) return
    const key = newSubject.name.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '') + '_' + Date.now()
    const methods = newSubject.methods.split('\n').map(m => m.trim()).filter(Boolean)
    update('subjects', [...settings.subjects, { key, name: newSubject.name.trim(), emoji: newSubject.emoji, color: newSubject.color, textColor: newSubject.textColor, methods }])
    setNewSubject({ name: '', emoji: '📚', color: COLORS[0].color, textColor: COLORS[0].textColor, methods: '' })
    setShowSubjectForm(false)
  }

  const normalizeMethods = (methods) =>
    (methods || []).map(m => typeof m === 'string' ? { label: m, duration: '' } : { label: m.label || '', duration: m.duration || '' })

  const updateMethod = (subjectKey, idx, field, value) => {
    update('subjects', settings.subjects.map(s => {
      if (s.key !== subjectKey) return s
      const methods = normalizeMethods(s.methods)
      methods[idx] = { ...methods[idx], [field]: value }
      return { ...s, methods: methods.map(m => ({ label: m.label, ...(m.duration ? { duration: Number(m.duration) } : {}) })) }
    }))
  }

  const addMethod = (subjectKey) => {
    update('subjects', settings.subjects.map(s => {
      if (s.key !== subjectKey) return s
      const methods = normalizeMethods(s.methods)
      return { ...s, methods: [...methods.map(m => ({ label: m.label, ...(m.duration ? { duration: Number(m.duration) } : {}) })), { label: '' }] }
    }))
  }

  const removeMethod = (subjectKey, idx) => {
    update('subjects', settings.subjects.map(s => {
      if (s.key !== subjectKey) return s
      const methods = normalizeMethods(s.methods).filter((_, i) => i !== idx)
      return { ...s, methods: methods.map(m => ({ label: m.label, ...(m.duration ? { duration: Number(m.duration) } : {}) })) }
    }))
  }

  const updateSubjectColor = (key, color, textColor) => {
    update('subjects', settings.subjects.map(s => s.key === key ? { ...s, color, textColor } : s))
  }

  const updateSubjectNotes = (key, notes) => {
    update('subjects', settings.subjects.map(s => s.key === key ? { ...s, notes } : s))
  }

  const updateSubjectResources = (key, resources) => {
    update('subjects', settings.subjects.map(s => s.key === key ? { ...s, resources } : s))
  }

  const moveSubject = (key, dir) => {
    const arr = [...settings.subjects]
    const i = arr.findIndex(s => s.key === key)
    const j = i + dir
    if (j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    update('subjects', arr)
  }

  const [newResourceUrl, setNewResourceUrl] = useState('')
  const [newResourceLabel, setNewResourceLabel] = useState('')

  const addResource = (key) => {
    if (!newResourceUrl.trim()) return
    const subject = settings.subjects.find(s => s.key === key)
    const resources = [...(subject.resources || []), { label: newResourceLabel.trim() || newResourceUrl.trim(), url: newResourceUrl.trim() }]
    updateSubjectResources(key, resources)
    setNewResourceUrl('')
    setNewResourceLabel('')
  }

  const removeResource = (subjectKey, idx) => {
    const subject = settings.subjects.find(s => s.key === subjectKey)
    const resources = (subject.resources || []).filter((_, i) => i !== idx)
    updateSubjectResources(subjectKey, resources)
  }

  const toggleSchedule = (day, subjectKey) => {
    const current = settings.schedule[day] || []
    const next    = current.includes(subjectKey) ? current.filter(k => k !== subjectKey) : [...current, subjectKey]
    update('schedule', { ...settings.schedule, [day]: next })
  }

  const [subjectTargets, setSubjectTargets] = useState(() => { try { return JSON.parse(localStorage.getItem('subject-targets')) || {} } catch { return {} } })
  const saveSubjectTargets = (updated) => { setSubjectTargets(updated); localStorage.setItem('subject-targets', JSON.stringify(updated)) }
  const getTarget = (key) => {
    const val = subjectTargets[key]
    const num = parseFloat(val)
    if (val !== undefined && val !== '' && !isNaN(num) && num > 0) return num
    return settings.hoursGoal / Math.max(1, settings.subjects?.length || 1)
  }

  const [links, setLinksState] = useState(() => { try { return JSON.parse(localStorage.getItem('quick-links')) || [] } catch { return [] } })
  const [newLink, setNewLink] = useState({ label: '', url: '', emoji: '🔗' })
  const saveLinks = (updated) => { setLinksState(updated); localStorage.setItem('quick-links', JSON.stringify(updated)) }

  const exportData = () => {
    downloadBackupData(
      collectBackupData(),
      `wsidnx-backup-${new Date().toISOString().split('T')[0]}.json`,
    )
  }

  const importData = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setPendingImport(null)
    setImportError('')
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result)
        const errors = validateBackupData(data)
        if (errors.length > 0) {
          setImportError(`Ficheiro inválido: ${errors.join('; ')}`)
          return
        }
        const entries = Object.entries(data).filter(([key, value]) => isBackupKey(key) && value !== null && value !== undefined)
        if (entries.length === 0) {
          setImportError('O ficheiro não contém dados reconhecidos para restaurar.')
          return
        }
        setPendingImport({ filename: file.name, data, entries })
      } catch (err) {
        setImportError(`Ficheiro inválido: ${err.message || 'JSON mal formatado'}`)
      }
    }
    reader.onerror = () => setImportError('Não foi possível ler o ficheiro selecionado.')
    reader.readAsText(file)
    e.target.value = ''
  }

  const confirmImport = async () => {
    if (!pendingImport || importing) return
    setImporting(true)
    setImportError('')
    try {
      const backupName = `wsidnx-copia-seguranca-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
      downloadBackupData(collectBackupData(), backupName)
      const importedSettings = pendingImport.data['user-settings']
      if (importedSettings && window.electronAPI?.saveSettings) {
        await window.electronAPI.saveSettings(importedSettings)
      }
      pendingImport.entries.forEach(([key, value]) => {
        localStorage.setItem(key, JSON.stringify(value))
      })
      const synced = await syncRestoredKeys(pendingImport.entries.map(([key]) => key))
      if (!synced) {
        setImportError('A cópia foi reposta neste dispositivo, mas não chegou à cloud. Mantém a app aberta e tenta novamente antes de voltar a carregar a página.')
        setImporting(false)
        return
      }
      window.location.reload()
    } catch (error) {
      setImportError(`Não foi possível concluir o restauro: ${error.message || 'erro desconhecido'}`)
      setImporting(false)
    }
  }

  const removeSubject = (key) => {
    if (!window.confirm(`Remover ${getSubjectLabel(settings).toLowerCase()}? Esta ação não pode ser desfeita.`)) return
    update('subjects', settings.subjects.filter(s => s.key !== key))
    const newSchedule = {}
    Object.entries(settings.schedule).forEach(([day, keys]) => {
      newSchedule[day] = keys.filter(k => k !== key)
    })
    update('schedule', newSchedule)
  }

  const notifications = {
    morningReminder: true,
    deadlines: true,
    endOfDay: true,
    morningTime: '08:00',
    deadlinesTime: '09:00',
    endOfDayTime: '20:00',
    ...(settings.notifications || {}),
  }
  const updateNotification = (key, value) =>
    update('notifications', { ...notifications, [key]: value })

  // Period / goals calculations (used in cadeiras section)
  const today = new Date(); today.setHours(0,0,0,0)
  const periodStart = settings.periodStart ? new Date(settings.periodStart) : null
  const periodEnd   = settings.periodEnd   ? new Date(settings.periodEnd)   : null
  const totalDays     = periodStart && periodEnd ? Math.round((periodEnd - periodStart) / 86400000) : null
  const daysElapsed   = periodStart ? Math.max(0, Math.round((today - periodStart) / 86400000)) : null
  const daysRemaining = periodEnd   ? Math.max(0, Math.round((periodEnd - today) / 86400000)) : null
  const weeksRemaining = daysRemaining ? Math.max(1, daysRemaining / 7) : 1
  const totalTarget = settings.subjects?.filter(s => !s.closed).reduce((a, s) => a + getTarget(s.key), 0) || 0

  return (
    <div className="fade-in settings-page">
      <div className="page-header">
        <h1>Definições</h1>
        <p className="subtitle">Personaliza a app ao teu gosto</p>
      </div>

      {/* Section tabs */}
      <div className="settings-tabs">
        {SECTIONS.map(s => (
          <button
            key={s.id}
            className={`settings-tab ${section === s.id ? 'active' : ''}`}
            onClick={() => setSection(s.id)}
          >
            {smartEmoji(s.emoji)} {s.id === 'cadeiras' ? getSubjectLabel(settings, 2) : s.label}
          </button>
        ))}
      </div>

      {/* ── PERFIL ── */}
      {section === 'perfil' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-body">
              <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-700)', fontWeight: 700, marginBottom: 8 }}>Modelo de utilização</p>
              <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginBottom: 14 }}>
                Adapta a linguagem da app ao teu contexto. Podes alterar os termos livremente.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
                {PROFILE_TYPES.map(profile => (
                  <button
                    key={profile.id}
                    className={settings.userType === profile.id ? 'btn btn-primary' : 'btn btn-secondary'}
                    aria-pressed={settings.userType === profile.id}
                    onClick={() => updateUserType(profile.id)}
                  >
                    {profile.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div>
                  <label style={labelStyle}>Termo no singular</label>
                  <input style={inputStyle} value={settings.subjectLabel || ''} onChange={event => update('subjectLabel', event.target.value)} />
                </div>
                <div>
                  <label style={labelStyle}>Termo no plural</label>
                  <input style={inputStyle} value={settings.subjectLabelPlural || ''} onChange={event => update('subjectLabelPlural', event.target.value)} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── CADEIRAS ── */}
      {section === 'cadeiras' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* Subject list */}
          <div>
            <p style={subHeadStyle}>{getSubjectLabel(settings, 2).toUpperCase()}</p>
            {settings.subjects.map((s, idx) => (
              <div key={s.key} style={{ background: s.closed ? 'var(--gray-50)' : 'var(--white)', border: '1px solid var(--gray-200)', borderRadius: 'var(--r)', marginBottom: 10, overflow: 'hidden', opacity: s.closed ? 0.75 : 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderLeft: `4px solid ${s.closed ? 'var(--gray-200)' : s.color}` }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <button onClick={() => moveSubject(s.key, -1)} disabled={idx === 0} style={{ background: 'none', border: 'none', cursor: idx === 0 ? 'default' : 'pointer', color: 'var(--gray-300)', fontSize: 'var(--t-caption)', padding: 0, lineHeight: 1 }}>▲</button>
                    <button onClick={() => moveSubject(s.key, 1)} disabled={idx === settings.subjects.length - 1} style={{ background: 'none', border: 'none', cursor: idx === settings.subjects.length - 1 ? 'default' : 'pointer', color: 'var(--gray-300)', fontSize: 'var(--t-caption)', padding: 0, lineHeight: 1 }}>▼</button>
                  </div>
                  <span style={{ fontSize: '1.2rem', filter: s.closed ? 'grayscale(1)' : 'none' }}>{s.emoji}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                      <p style={{ fontWeight: 700, fontSize: 'var(--t-body)', color: s.closed ? 'var(--gray-400)' : s.textColor, margin: 0 }}>{s.name}</p>
                      {s.closed && (
                        <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, padding: '1px 7px', borderRadius: 99, background: 'var(--gray-200)', color: 'var(--gray-500)' }}>
                          fechada
                        </span>
                      )}
                    </div>
                    <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0 }}>{s.methods?.length || 0} métodos · {(s.resources || []).length} recursos</p>
                  </div>
                  {s.closed ? (
                    <button
                      onClick={() => update('subjects', settings.subjects.map(sub => sub.key === s.key ? { ...sub, closed: false } : sub))}
                      style={{ fontSize: 'var(--t-caption)', fontWeight: 600, color: 'var(--gray-500)', background: 'none', border: '1px solid var(--gray-300)', borderRadius: 'var(--r)', padding: '4px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                    >
                      <ArchiveRestore size={12} /> Reabrir
                    </button>
                  ) : (
                    <button onClick={() => setEditingSubject(editingSubject === s.key ? null : s.key)} style={{ fontSize: 'var(--t-caption)', fontWeight: 600, color: 'var(--rose-400)', background: 'none', border: 'none', cursor: 'pointer' }}>
                      {editingSubject === s.key ? 'Fechar' : 'Editar'}
                    </button>
                  )}
                  <button className="btn btn-ghost" onClick={() => removeSubject(s.key)}><Trash2 size={13} /></button>
                </div>
                {editingSubject === s.key && (
                  <div style={{ padding: '12px 16px', borderTop: '1px solid var(--gray-100)', background: 'var(--gray-50)', display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                      <label style={labelStyle}>Cor</label>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {COLORS.map(c => (
                          <button key={c.color} onClick={() => updateSubjectColor(s.key, c.color, c.textColor)} style={{ width: 28, height: 28, borderRadius: '50%', background: c.color, border: `3px solid ${s.color === c.color ? 'var(--gray-800)' : 'transparent'}`, cursor: 'pointer' }} />
                        ))}
                      </div>
                    </div>
                    <div>
                      <label style={labelStyle}>Métodos de estudo</label>
                      {normalizeMethods(s.methods).map((m, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                          <input
                            value={m.label}
                            onChange={e => updateMethod(s.key, i, 'label', e.target.value)}
                            placeholder="Ex: Fazer resumo"
                            style={{ ...inputStyle, flex: 1, fontSize: 'var(--t-body)' }}
                          />
                          <input
                            type="number"
                            value={m.duration}
                            onChange={e => updateMethod(s.key, i, 'duration', e.target.value)}
                            placeholder="min"
                            min="5"
                            max="240"
                            title="Duração em minutos"
                            style={{ ...inputStyle, width: 62, fontSize: 'var(--t-body)', textAlign: 'center' }}
                          />
                          <button
                            onClick={() => removeMethod(s.key, i)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-300)', fontSize: '1rem', padding: '0 4px', lineHeight: 1 }}>×</button>
                        </div>
                      ))}
                      <button
                        onClick={() => addMethod(s.key)}
                        style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-500)', background: 'none', border: '1px dashed var(--gray-200)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', marginTop: 2 }}>
                        + Método
                      </button>
                    </div>
                    <div>
                      <label style={labelStyle}>Notas rápidas</label>
                      <textarea
                        rows={3}
                        style={{ ...inputStyle, resize: 'vertical' }}
                        value={s.notes || ''}
                        onChange={e => updateSubjectNotes(s.key, e.target.value)}
                        placeholder="Notas, dicas, professores, horários..."
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Recursos & links</label>
                      {(s.resources || []).map((r, i) => (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                          <a href={r.url} target="_blank" rel="noopener noreferrer" style={{ flex: 1, fontSize: 'var(--t-body)', color: 'var(--purple-dark)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            🔗 {r.label}
                          </a>
                          <button onClick={() => removeResource(s.key, i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-300)', fontSize: 'var(--t-body)' }}>×</button>
                        </div>
                      ))}
                      <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                        <input
                          type="text"
                          placeholder="Label (opcional)"
                          value={newResourceLabel}
                          onChange={e => setNewResourceLabel(e.target.value)}
                          style={{ ...inputStyle, flex: 1 }}
                        />
                        <input
                          type="url"
                          placeholder="URL"
                          value={newResourceUrl}
                          onChange={e => setNewResourceUrl(e.target.value)}
                          onKeyDown={e => e.key === 'Enter' && addResource(s.key)}
                          style={{ ...inputStyle, flex: 2 }}
                        />
                        <button className="btn btn-secondary" onClick={() => addResource(s.key)}>+</button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {showSubjectForm ? (
              <div style={{ background: 'var(--gray-50)', border: '1px dashed var(--gray-200)', borderRadius: 'var(--r)', padding: 16 }}>
                <div style={{ marginBottom: 10 }}>
                  <label style={labelStyle}>Nome</label>
                  <input type="text" style={inputStyle} placeholder={`Ex: ${getSubjectLabel(settings).toLowerCase()} de Matemática, Python...`} value={newSubject.name} onChange={e => setNewSubject(p => ({ ...p, name: e.target.value }))} autoFocus />
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label style={labelStyle}>Emoji</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                    {EMOJIS.map(e => (
                      <button key={e} onClick={() => setNewSubject(p => ({ ...p, emoji: e }))} style={{ width: 32, height: 32, borderRadius: 6, border: `2px solid ${newSubject.emoji === e ? 'var(--rose-400)' : 'var(--gray-200)'}`, background: newSubject.emoji === e ? 'var(--rose-50)' : 'var(--white)', cursor: 'pointer', fontSize: 'var(--t-body)' }}>{e}</button>
                    ))}
                  </div>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label style={labelStyle}>Cor</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {COLORS.map(c => (
                      <button key={c.color} onClick={() => setNewSubject(p => ({ ...p, color: c.color, textColor: c.textColor }))} style={{ width: 28, height: 28, borderRadius: '50%', background: c.color, border: `3px solid ${newSubject.color === c.color ? 'var(--gray-800)' : 'transparent'}`, cursor: 'pointer' }} />
                    ))}
                  </div>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={labelStyle}>Métodos de estudo (um por linha)</label>
                  <textarea rows={3} style={{ ...inputStyle, resize: 'vertical' }} placeholder={'Ex:\nLer o capítulo\nFazer resumo'} value={newSubject.methods} onChange={e => setNewSubject(p => ({ ...p, methods: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn btn-primary" onClick={addSubject}><Plus size={13} /> Adicionar</button>
                  <button className="btn btn-ghost" onClick={() => setShowSubjectForm(false)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary" style={{ flex: 1, justifyContent: 'center' }}
                  onClick={() => { setNewSubject({ name: '', emoji: '📚', color: COLORS[0].color, textColor: COLORS[0].textColor, methods: '' }); setShowSubjectForm(true) }}>
                  <Plus size={14} /> Adicionar {getSubjectLabel(settings).toLowerCase()}
                </button>
              </div>
            )}
          </div>

          {/* Schedule */}
          <div>
            <p style={subHeadStyle}>PLANO DIÁRIO</p>
            <div className="card">
              <div className="card-body">
                <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-500)', marginBottom: 16 }}>Define o que estudas em cada dia da semana. Isto gera as tarefas automaticamente.</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {[1,2,3,4,5,6,0].map(day => (
                    <div key={day}>
                      <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-600)', marginBottom: 6 }}>{DAY_NAMES[day]}</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {settings.subjects.filter(s => !s.closed).map(s => {
                          const active = (settings.schedule[day] || []).includes(s.key)
                          return (
                            <button key={s.key} onClick={() => toggleSchedule(day, s.key)} style={{
                              padding: '5px 12px', borderRadius: 50, fontFamily: 'inherit', fontSize: 'var(--t-caption)', fontWeight: 700, cursor: 'pointer',
                              border: `2px solid ${active ? s.color : 'var(--gray-200)'}`,
                              background: active ? s.color + '30' : 'var(--white)',
                              color: active ? s.textColor : 'var(--gray-400)',
                            }}>{s.emoji} {s.name}</button>
                          )
                        })}
                        {settings.subjects.filter(s => !s.closed).length === 0 && <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-400)' }}>Adiciona {getSubjectLabel(settings, 2).toLowerCase()} primeiro</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Period & Goals */}
          <div>
            <p style={subHeadStyle}>PERÍODO & METAS</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

              {/* Period */}
              <div className="card">
                <div className="card-body">
                  <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-500)', letterSpacing: 0.4, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 5 }}>{smartEmoji('📅')} Período letivo</p>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
                    <div>
                      <label style={labelStyle}>Início</label>
                      <input type="date" style={inputStyle} value={settings.periodStart || ''} onChange={e => update('periodStart', e.target.value)} />
                    </div>
                    <div>
                      <label style={labelStyle}>Fim</label>
                      <input type="date" style={inputStyle} value={settings.periodEnd || ''} onChange={e => update('periodEnd', e.target.value)} />
                    </div>
                  </div>
                  {totalDays && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--t-caption)', fontWeight: 600, color: 'var(--gray-600)' }}>
                      <span>{daysElapsed}d passados</span>
                      <span style={{ color: 'var(--rose-400)' }}>{daysRemaining}d restantes · {weeksRemaining.toFixed(1)} semanas</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="card">
                <label className="card-body" style={{ display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer' }}>
                  <input type="checkbox" checked={settings.examSeason === true} onChange={event => update('examSeason', event.target.checked)} />
                  <span style={{ flex: 1 }}>
                    <strong style={{ display: 'block', color: 'var(--gray-800)', fontSize: 'var(--t-body)' }}>Época de exames ativa</strong>
                    <span style={{ display: 'block', color: 'var(--gray-500)', fontSize: 'var(--t-caption)', marginTop: 3 }}>
                      Mostra em Hoje e no Diário de Bordo os tópicos agendados no calendário de Exames.
                    </span>
                  </span>
                </label>
              </div>

              {/* Per-subject targets */}
              {settings.subjects?.filter(s => !s.closed).length > 0 && (
                <div className="card">
                  <div className="card-body">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                      <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-500)', letterSpacing: 0.4 }}>📚 Metas por {getSubjectLabel(settings, 2).toLowerCase()}</p>
                      <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>Total: {totalTarget.toFixed(0)}h</span>
                    </div>
                    {settings.subjects.filter(s => !s.closed).map(s => {
                      const target = getTarget(s.key)
                      const weeklyNeeded = (target / weeksRemaining).toFixed(1)
                      const done = (() => { try { return (JSON.parse(localStorage.getItem('study-sessions')) || []).filter(x => x.subject === s.key).reduce((a,b) => a + b.hours, 0) } catch { return 0 } })()
                      const pct = Math.min(100, target > 0 ? Math.round(done / target * 100) : 0)
                      return (
                        <div key={s.key} style={{ marginBottom: 16 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                            <span style={{ fontSize: '1.1rem' }}>{s.emoji}</span>
                            <span style={{ flex: 1, fontSize: 'var(--t-body)', fontWeight: 700, color: 'var(--gray-800)' }}>{s.name}</span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <input
                                type="number" min="0" max="600" step="5"
                                value={subjectTargets[s.key] !== undefined ? subjectTargets[s.key] : Math.round(target)}
                                onChange={e => {
                                  const val = parseFloat(e.target.value)
                                  const updated = { ...subjectTargets, [s.key]: isNaN(val) ? e.target.value : val }
                                  saveSubjectTargets(updated)
                                }}
                                style={{ width: 70, fontFamily: 'inherit', fontSize: 'var(--t-body)', fontWeight: 700, border: '1.5px solid var(--gray-200)', borderRadius: 'var(--r)', padding: '5px 8px', outline: 'none', background: 'var(--white)', color: 'var(--gray-900)', textAlign: 'center' }}
                                onFocus={e => e.target.style.borderColor = 'var(--rose-300)'}
                                onBlur={e => e.target.style.borderColor = 'var(--gray-200)'}
                              />
                              <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', fontWeight: 600 }}>h</span>
                            </div>
                          </div>
                          <div className="progress-wrap" style={{ height: 6 }}>
                            <div className="progress-fill" style={{ width: `${pct}%`, height: '100%', background: s.color || 'var(--rose-300)' }} />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginTop: 3 }}>
                            <span>{done.toFixed(1)}h feitas de {target.toFixed(0)}h ({pct}%)</span>
                            <span>~{weeklyNeeded}h/semana</span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── NOTAS ── */}
      {section === 'notas' && <GradesPanel settings={settings} />}

      {/* ── PREFERÊNCIAS ── */}
      {section === 'preferencias' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

          <DeadlineTypesEditor settings={settings} update={update} inputStyle={inputStyle} subHeadStyle={subHeadStyle} />
          <WeeklyReviewSettings />

          <div>
            <p style={subHeadStyle}>PLANO SEMANAL</p>
            <div className="card">
              <div className="card-body">
                <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginBottom: 14 }}>
                  O plano gerado por código respeita o dia protegido e estes limites. Cada bloco sugerido corresponde a uma hora.
                </p>
                <div style={{ maxWidth: 360, marginBottom: 18 }}>
                  <label style={labelStyle}>Dia protegido</label>
                  <select
                    style={inputStyle}
                    value={settings.protectedDay ?? ''}
                    onChange={event => update('protectedDay', event.target.value === '' ? null : Number(event.target.value))}
                  >
                    <option value="">Sem dia protegido</option>
                    {DAY_LABELS.map((day, index) => <option key={day} value={index}>{day}</option>)}
                  </select>
                </div>
                <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-600)', fontWeight: 700, marginBottom: 8 }}>
                  Limite de horas por {getSubjectLabel(settings).toLowerCase()} / semana
                </p>
                {settings.subjects.filter(subject => !subject.closed).length === 0 ? (
                  <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>Adiciona uma matéria para definir limites.</p>
                ) : settings.subjects.filter(subject => !subject.closed).map(subject => (
                  <div key={subject.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--gray-100)' }}>
                    <span style={{ flex: 1, color: 'var(--gray-700)', fontSize: 'var(--t-body)' }}>{subject.emoji} {subject.name}</span>
                    <input
                      type="number"
                      min="1"
                      max="168"
                      step="1"
                      aria-label={`Limite semanal: ${subject.name}`}
                      placeholder="Sem limite"
                      value={settings.weeklyAreaHours?.[subject.key] ?? ''}
                      onChange={event => updateWeeklyLimit(subject.key, event.target.value)}
                      style={{ ...inputStyle, width: 120, textAlign: 'right' }}
                    />
                    <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>h</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Appearance */}
          <div>
            <p style={subHeadStyle}>APARÊNCIA</p>
            <div className="card">
              <div className="card-body">
                <div style={{ marginBottom: 20 }}>
                  <label style={labelStyle}>Tema</label>
                  <div style={{ display: 'flex', gap: 10 }}>
                    {[{ id: 'light', label: '☀️ Claro' }, { id: 'dark', label: '🌙 Escuro' }].map(t => (
                      <button key={t.id} onClick={() => update('theme', t.id)} style={{
                        flex: 1, padding: '12px', borderRadius: 'var(--r)', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: 'var(--t-body)',
                        border: `2px solid ${settings.theme === t.id ? 'var(--rose-400)' : 'var(--gray-200)'}`,
                        background: settings.theme === t.id ? 'var(--rose-50)' : 'var(--white)',
                        color: settings.theme === t.id ? 'var(--rose-400)' : 'var(--gray-600)',
                      }}>{t.label}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Wake / sleep times */}
          <div>
            <p style={subHeadStyle}>HORÁRIO DO DIA</p>
            <div className="card">
              <div className="card-body">
                <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginBottom: 14 }}>Usado para personalizar notificações ao longo do dia.</p>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={labelStyle}>Acordar às</label>
                    <input type="time" style={inputStyle} value={settings.wakeTime || '08:00'} onChange={e => update('wakeTime', e.target.value)} />
                  </div>
                  <div>
                    <label style={labelStyle}>Dormir às</label>
                    <input type="time" style={inputStyle} value={settings.sleepTime || '23:00'} onChange={e => update('sleepTime', e.target.value)} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Notifications */}
          <div>
            <p style={subHeadStyle}>NOTIFICAÇÕES</p>
            <div className="card">
              <div className="card-body">
                <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginBottom: 20 }}>
                  Ativa ou desativa cada tipo de notificação. As notificações requerem permissão do sistema.
                </p>
                {[
                  { id: 'morning', key: 'morningReminder', timeKey: 'morningTime', label: 'Lembrete da manhã', desc: 'Uma nota para começar o dia.' },
                  { id: 'deadlines', key: 'deadlines', timeKey: 'deadlinesTime', label: 'Prazos', desc: 'Aviso de exames e prazos próximos.' },
                  { id: 'endOfDay', key: 'endOfDay', timeKey: 'endOfDayTime', label: 'Fim do dia', desc: 'Resumo das horas registadas hoje.' },
                ].map(({ id, key, timeKey, label, desc }) => {
                  const val = notifications[key] !== false
                  return (
                    <div key={id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, gap: 16 }}>
                      <div>
                        <p style={{ fontSize: 'var(--t-body)', fontWeight: 700, color: 'var(--gray-700)', margin: 0 }}>{label}</p>
                        <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: '2px 0 0' }}>{desc}</p>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <input type="time" aria-label={`Hora: ${label}`} style={{ ...inputStyle, width: 120 }}
                          value={notifications[timeKey]} onChange={e => updateNotification(timeKey, e.target.value)} />
                        <button
                          aria-label={`${val ? 'Desativar' : 'Ativar'} ${label}`}
                          aria-pressed={val}
                          onClick={() => updateNotification(key, !val)}
                          style={{
                            flexShrink: 0, width: 44, height: 24, borderRadius: 'var(--r)', border: 'none', cursor: 'pointer',
                            background: val ? 'var(--rose-400)' : 'var(--gray-200)',
                            transition: 'background 0.2s', position: 'relative',
                          }}
                        >
                          <span style={{
                            position: 'absolute', top: 3, left: val ? 23 : 3, width: 18, height: 18,
                            borderRadius: '50%', background: 'white', transition: 'left 0.2s',
                          }} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Quick links */}
          <div>
            <p style={subHeadStyle}>LINKS RÁPIDOS</p>
            {links.map((link, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', background: 'var(--white)', border: '1px solid var(--gray-200)', borderRadius: 'var(--r)', marginBottom: 8 }}>
                <span style={{ fontSize: '1.1rem' }}>{link.emoji}</span>
                <div style={{ flex: 1 }}>
                  <p style={{ fontWeight: 700, fontSize: 'var(--t-body)', color: 'var(--gray-800)', margin: 0 }}>{link.label}</p>
                  <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0 }}>{link.url}</p>
                </div>
                <button className="btn btn-ghost" onClick={() => saveLinks(links.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
              </div>
            ))}
            <div style={{ background: 'var(--gray-50)', border: '1px dashed var(--gray-200)', borderRadius: 'var(--r)', padding: 16, marginTop: 8 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr 1fr', gap: 10, marginBottom: 10, alignItems: 'end' }}>
                <div>
                  <label style={labelStyle}>Emoji</label>
                  <input type="text" style={{ ...inputStyle, width: 56, textAlign: 'center' }} maxLength={2} value={newLink.emoji} onChange={e => setNewLink(p => ({ ...p, emoji: e.target.value }))} />
                </div>
                <div>
                  <label style={labelStyle}>Nome</label>
                  <input type="text" style={inputStyle} placeholder="Ex: Moodle" value={newLink.label} onChange={e => setNewLink(p => ({ ...p, label: e.target.value }))} />
                </div>
                <div>
                  <label style={labelStyle}>URL</label>
                  <input type="url" style={inputStyle} placeholder="https://..." value={newLink.url} onChange={e => setNewLink(p => ({ ...p, url: e.target.value }))} />
                </div>
              </div>
              <button className="btn btn-primary" onClick={() => {
                if (!newLink.label.trim() || !newLink.url.trim()) return
                saveLinks([...links, { ...newLink }])
                setNewLink({ label: '', url: '', emoji: '🔗' })
              }}><Plus size={13} /> Adicionar link</button>
            </div>
          </div>
        </div>
      )}

      {/* ── DADOS AVANÇADOS ── */}
      {section === 'perfil' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 20 }}>
          <div className="card">
            <div className="card-body" role="status" aria-live="polite">
              <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-600)', fontWeight: 700, marginBottom: 6 }}>Sincronização</p>
              <p style={{ fontSize: 'var(--t-caption)', color: syncStatus.state === 'error' ? 'var(--red-500)' : 'var(--gray-500)', marginBottom: 6 }}>
                {syncStatus.state === 'synced' && 'Dados sincronizados com a conta.'}
                {syncStatus.state === 'syncing' && 'A sincronizar alterações…'}
                {syncStatus.state === 'pending' && 'Alterações à espera de sincronização.'}
                {syncStatus.state === 'error' && 'Não foi possível sincronizar. Os dados continuam guardados neste dispositivo.'}
                {syncStatus.state === 'offline' && 'Sem sessão cloud: os dados ficam guardados neste dispositivo.'}
              </p>
              {syncStatus.lastSyncedAt && (
                <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: '0 0 10px' }}>
                  Última sincronização: {new Date(syncStatus.lastSyncedAt).toLocaleString('pt-PT')}
                </p>
              )}
              {syncStatus.state === 'error' && (
                <button
                  className="btn btn-secondary"
                  disabled={retryingSync}
                  onClick={async () => {
                    setRetryingSync(true)
                    try { await retryCloudSync() } finally { setRetryingSync(false) }
                  }}
                >
                  {retryingSync ? 'A tentar…' : 'Tentar novamente'}
                </button>
              )}
            </div>
          </div>
          {(() => {
            try {
              let bytes = 0
              for (const k of Object.keys(localStorage)) bytes += (localStorage.getItem(k) || '').length * 2
              const mb = bytes / (1024 * 1024)
              const pct = Math.min(100, Math.round(mb / 5 * 100))
              if (mb < 1) return null
              return (
                <div className="card" style={{ border: mb >= 3 ? '1.5px solid #fbbf24' : '1px solid var(--gray-200)', background: mb >= 3 ? 'var(--amber-50)' : undefined }}>
                  <div className="card-body">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <p style={{ fontWeight: 700, color: mb >= 3 ? '#b45309' : 'var(--gray-700)', margin: 0, fontSize: 'var(--t-body)' }}>
                        {mb >= 3 ? '⚠️ ' : '💾 '}Armazenamento local
                      </p>
                      <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: mb >= 3 ? '#b45309' : 'var(--gray-500)' }}>
                        {mb.toFixed(1)} MB / 5 MB
                      </span>
                    </div>
                    <div style={{ height: 6, background: 'var(--gray-100)', borderRadius: 99, overflow: 'hidden', marginBottom: 6 }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: mb >= 4 ? '#ef4444' : mb >= 3 ? '#f59e0b' : '#16a34a', borderRadius: 99 }} />
                    </div>
                    {mb >= 3 && (
                      <p style={{ fontSize: 'var(--t-caption)', color: '#b45309', margin: 0 }}>
                        Estás perto do limite. Exporta os dados e elimina sessões antigas para libertar espaço.
                      </p>
                    )}
                  </div>
                </div>
              )
            } catch { return null }
          })()}
          <div className="card">
            <div className="card-body">
              <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-600)', fontWeight: 600, marginBottom: 6 }}>Exportar / importar dados</p>
              <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginBottom: 12 }}>
                Exporta os dados deste dispositivo. Ao restaurar, os valores das chaves incluídas no ficheiro são substituídos; os restantes dados mantêm-se.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn btn-secondary" onClick={exportData}>
                  💾 Exportar JSON
                </button>
                <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                  📂 Importar JSON
                  <input type="file" accept=".json" onChange={importData} style={{ display: 'none' }} />
                </label>
              </div>
              {importError && <p role="alert" style={{ color: 'var(--red-500)', fontSize: 'var(--t-caption)', marginTop: 12 }}>{importError}</p>}
              {pendingImport && (
                <div role="dialog" aria-modal="true" aria-labelledby="restore-preview-title" style={{ marginTop: 16, padding: 16, border: '1px solid var(--gray-200)', borderRadius: 'var(--r)', background: 'var(--gray-50)' }}>
                  <p id="restore-preview-title" style={{ fontSize: 'var(--t-body)', color: 'var(--gray-700)', fontWeight: 700, marginBottom: 6 }}>Rever restauro</p>
                  <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-500)', marginBottom: 8 }}>
                    {pendingImport.filename} · {pendingImport.entries.length} categorias de dados.
                    Será descarregada uma cópia de segurança deste dispositivo antes de importar.
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {pendingImport.entries.slice(0, 8).map(([key, value]) => {
                      const count = Array.isArray(value) ? `${value.length} registos` : value && typeof value === 'object' ? `${Object.keys(value).length} campos` : '1 valor'
                      return <span key={key} style={{ padding: '3px 8px', borderRadius: 99, background: 'var(--white)', border: '1px solid var(--gray-200)', color: 'var(--gray-600)', fontSize: 'var(--t-caption)' }}>{key}: {count}</span>
                    })}
                    {pendingImport.entries.length > 8 && <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-500)', alignSelf: 'center' }}>+{pendingImport.entries.length - 8} outras</span>}
                  </div>
                  <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-500)', marginBottom: 12 }}>
                    Só serão alteradas as categorias presentes neste ficheiro. Confirma apenas se reconheces a cópia.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className="btn btn-secondary" onClick={() => setPendingImport(null)} disabled={importing}>Cancelar</button>
                    <button className="btn btn-primary" onClick={confirmImport} disabled={importing}>
                      {importing ? 'A importar…' : 'Descarregar cópia e importar'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-body">
              <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-600)', fontWeight: 600, marginBottom: 6 }}>Arquivar semestre</p>
              <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginBottom: 12 }}>
                Guarda um resumo deste semestre para comparar com os próximos em Estatísticas.
              </p>
              <button className="btn btn-secondary" onClick={handleArchiveSemester}>
                📦 Arquivar semestre atual
              </button>
              {archivedSemesters.length > 0 && (
                <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginTop: 8 }}>
                  {archivedSemesters.length} semestre{archivedSemesters.length !== 1 ? 's' : ''} arquivado{archivedSemesters.length !== 1 ? 's' : ''}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

const labelStyle = { display: 'block', fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--gray-500)', marginBottom: 5, letterSpacing: 0.4 }
const inputStyle = { width: '100%', fontFamily: 'inherit', fontSize: 'var(--t-body)', border: '1.5px solid var(--gray-200)', borderRadius: 'var(--r)', padding: '9px 12px', outline: 'none', background: 'var(--white)', color: 'var(--gray-900)', boxSizing: 'border-box' }
const subHeadStyle = { fontSize: 'var(--t-caption)', fontWeight: 800, color: 'var(--gray-400)', letterSpacing: '0.08em', marginBottom: 10 }