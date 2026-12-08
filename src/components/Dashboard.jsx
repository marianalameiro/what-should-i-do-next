import InboxList from './InboxList'
import UpcomingDeadlines from './UpcomingDeadlines'
import { getAssessmentTypeNames } from '../utils/deadlineTypes'
import { useState, useEffect, useMemo } from 'react'
import { ChevronRight, Target, TrendingUp, TrendingDown, Minus, RotateCcw } from 'lucide-react'
import { getTasksForDay } from '../data/schedule'
import { getMondayOfWeek, daysUntil } from '../utils/dates'
import { suggestNextSession } from '../utils/suggestNextSession'
import { recommendTasksByTime } from '../utils/recommendTasksByTime'
import { withoutClosedSubjects } from '../utils/subjects'
import { SundayPlanning } from './SundayPlanning'
import { getSubjectLabel } from '../utils/subjectLabels'
import { getScheduledTopicsForDate } from '../lib/examSchedule'

const TODAY = new Date()

function loadSessions()      { try { return JSON.parse(localStorage.getItem('study-sessions')) || [] } catch { return [] } }
function loadExams()         { try { return JSON.parse(localStorage.getItem('exams')) || [] } catch { return [] } }
function loadDone()          { try { return JSON.parse(localStorage.getItem(`tasks-${TODAY.toDateString()}`)) || {} } catch { return {} } }
function loadTargets()       { try { return JSON.parse(localStorage.getItem('subject-targets')) || {} } catch { return {} } }
function loadWeeklyTargets() { try { return JSON.parse(localStorage.getItem('weekly-targets')) || {} } catch { return {} } }
function loadExtra()         { try { return JSON.parse(localStorage.getItem('extra-tasks')) || [] } catch { return [] } }
function loadMatrix()        { try { return JSON.parse(localStorage.getItem('eisenhower-overrides')) || {} } catch { return {} } }
// Plano semanal mais recente — visível só durante a semana (7 dias após ser criado).
function loadCurrentWeekPlan() {
  try {
    const plans = JSON.parse(localStorage.getItem('weekly-plans')) || []
    const latest = plans[0]
    if (!latest?.createdAt) return null
    return (Date.now() - latest.createdAt) <= 7 * 86400000 ? latest : null
  } catch { return null }
}

const QUADRANT_PRIORITY = { Q1: 0, Q2: 1, Q3: 2, Q4: 3 }

function rankTasks(todayGroups, extra, done, matrix, subjects) {
  const candidates = []
  for (const g of todayGroups) {
    const subj = subjects.find(s => s.key === g.subjectKey)
    for (const t of g.tasks) {
      if (!done[t.id]) candidates.push({ ...t, subjectKey: g.subjectKey, subjectName: subj?.name, subjectEmoji: subj?.emoji, subjectColor: subj?.color })
    }
  }
  for (const t of extra) {
    if (!done[t.id]) {
      let subj = null
      if (t.subjectKey) subj = subjects.find(s => s.key === t.subjectKey)
      if (!subj && t.emoji) subj = subjects.find(s => s.emoji === t.emoji)
      candidates.push({
        ...t,
        subjectKey:   subj?.key   ?? null,
        subjectName:  subj?.name  ?? null,
        subjectEmoji: subj?.emoji ?? t.emoji ?? null,
        subjectColor: subj?.color ?? null,
      })
    }
  }
  candidates.sort((a, b) => {
    const qa = QUADRANT_PRIORITY[matrix[a.id]] ?? 4
    const qb = QUADRANT_PRIORITY[matrix[b.id]] ?? 4
    return qa - qb
  })
  return candidates
}

const MOODS = [
  { emoji: '😴', label: 'Cansaço' },
  { emoji: '😐', label: 'Normal' },
  { emoji: '😊', label: 'Bem' },
  { emoji: '🔥', label: 'Flow' },
]

function weekDayNumber() { const d = TODAY.getDay(); return d === 0 ? 7 : d }
function shouldShowBehind() { return weekDayNumber() > 1 }


function hoursThisWeek(sessions) {
  const monday = getMondayOfWeek(TODAY)
  return sessions.filter(s => new Date(s.date) >= monday).reduce((a, b) => a + (b.hours || 0), 0)
}

function hoursForSubjectThisWeek(sessions, key) {
  const monday = getMondayOfWeek(TODAY)
  return sessions.filter(s => s.subject === key && new Date(s.date) >= monday).reduce((a, b) => a + (b.hours || 0), 0)
}

function trackStatus(done, target) {
  if (!shouldShowBehind() || target < 0.1) return 'green'
  const pct = done / target * 100
  if (pct >= 80) return 'green'
  if (pct >= 50) return 'amber'
  return 'red'
}

function trackIcon(status) {
  if (status === 'green') return <TrendingUp size={11} />
  if (status === 'amber') return <Minus size={11} />
  return <TrendingDown size={11} />
}

function greetingText() {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const EXAM_TYPES = { includes: t => getAssessmentTypeNames().includes(t) }

function scoreSubject(s, sessions, exams, weeklyGoal) {
  const hrs  = hoursForSubjectThisWeek(sessions, s.key)
  const tNow = weeklyGoal * (weekDayNumber() / 7)
  const status = trackStatus(hrs, tNow)
  const nextE  = exams.find(e => e.date && EXAM_TYPES.includes(e.type) && daysUntil(e.date) >= 0 &&
    (e.subject?.toLowerCase() === s.name?.toLowerCase() || e.subject === s.key))
  const examDays = nextE ? daysUntil(nextE.date) : 999
  let score = 0
  if (status === 'red')   score += 100
  if (status === 'amber') score += 50
  score += Math.max(0, 100 - (tNow < 0.1 ? 100 : hrs / tNow * 100))
  if (examDays <= 7)  score += 200
  if (examDays <= 21) score += 80
  return { ...s, score, status, hrs, weeklyGoal, tNow }
}


export default function Dashboard({ onNavigate, settings, onOpenCadeira }) {
  const subjects = (settings?.subjects || []).filter(s => !s.closed)
  const [mood, setMood] = useState('😊')
  const [suggIdx, setSuggIdx] = useState(0)
  const [topTaskIdx, setTopTaskIdx] = useState(0)
  const [availableMinutes, setAvailableMinutes] = useState(60)
  const [weeklyTargets, setWeeklyTargets] = useState(loadWeeklyTargets)
  const [editTarget, setEditTarget] = useState(null)
  const [targetDraft, setTargetDraft] = useState('')
  const [showSundayPlanning, setShowSundayPlanning] = useState(false)
  const [weekPlan, setWeekPlan] = useState(loadCurrentWeekPlan)

  const SEMESTER_END   = settings?.periodEnd ? new Date(settings.periodEnd) : new Date(Date.now() + 120 * 86400000)
  const SEMESTER_START = settings?.periodStart ? new Date(settings.periodStart) : null
  const DAYS_REMAINING = Math.max(0, Math.round((SEMESTER_END - TODAY) / 86400000))
  const WEEKS_REMAINING = Math.max(1, DAYS_REMAINING / 7)
  // Ritmo semanal constante: total ÷ semanas totais do semestre (não as restantes).
  const TOTAL_WEEKS = SEMESTER_START ? Math.max(1, (SEMESTER_END - SEMESTER_START) / (7 * 86400000)) : WEEKS_REMAINING

  const getTarget = (key) => {
    const targets = loadTargets()
    const val = targets[key]
    const num = parseFloat(val)
    if (val !== undefined && val !== '' && !isNaN(num) && num > 0) return num
    return settings?.hoursGoal / Math.max(1, subjects.length) || 110
  }

  const [sessions, setSessions] = useState(loadSessions)

  useEffect(() => {
    const refresh = () => setSessions(loadSessions())
    const handler = (e) => { if (e.key === 'study-sessions') refresh() }
    window.addEventListener('storage', handler)
    const id = setInterval(refresh, 3000)
    return () => { window.removeEventListener('storage', handler); clearInterval(id) }
  }, [])

  const exams    = withoutClosedSubjects(loadExams(), settings)
  const done     = loadDone()

  const weekHrs  = hoursThisWeek(sessions)
  const totalHrs = sessions.reduce((a, b) => a + (b.hours || 0), 0)

  const lastWeekHrs = (() => {
    const monday = getMondayOfWeek(TODAY)
    const lastMonday = new Date(monday); lastMonday.setDate(monday.getDate() - 7)
    return sessions.filter(s => { const d = new Date(s.date); return d >= lastMonday && d < monday })
      .reduce((a, b) => a + (b.hours || 0), 0)
  })()
  const trendPct  = lastWeekHrs > 0 ? Math.round((weekHrs - lastWeekHrs) / lastWeekHrs * 100) : null
  const trendDiff = lastWeekHrs > 0 ? parseFloat((weekHrs - lastWeekHrs).toFixed(1)) : null

  // Today's tasks
  const todaySchedule = getTasksForDay(TODAY.getDay())
  const todayGroups   = todaySchedule.map(g => ({
    ...g,
    subject: subjects.find(s => s.key === g.subjectKey),
    tasks: g.tasks.map(t => ({ ...t, done: !!done[t.id] })),
  }))
  const allExtra      = loadExtra()
  // Filter extras to only those relevant for today (same logic as DailyView)
  const inferExtraDate = (t) => {
    if (t.createdDate) return t.createdDate
    try { const ts = parseInt(t.id.replace('extra-', ''), 10); if (!isNaN(ts) && ts > 1e12) return new Date(ts).toDateString() } catch {}
    return null
  }
  const todayExtraTasks = allExtra.filter(t => {
    if (t.recurrence === 'daily') return true
    if (t.recurrence === 'weekly') return TODAY.getDay() === t.createdDow
    const eff = inferExtraDate(t)
    return eff ? TODAY.toDateString() === eff : true
  })
  const pendingExtra  = todayExtraTasks.filter(t => !done[t.id])
  const allTodayCount = todaySchedule.flatMap(g => g.tasks).length + todayExtraTasks.length
  const allDoneCount  = todaySchedule.flatMap(g => g.tasks).filter(t => done[t.id]).length +
                        (todayExtraTasks.length - pendingExtra.length)
  const todayPct      = allTodayCount === 0 ? 100 : Math.round(allDoneCount / allTodayCount * 100)

  // Next exam
  const nextExam = exams.filter(e => daysUntil(e.date) > 0 && EXAM_TYPES.includes(e.type))
    .sort((a, b) => new Date(a.date) - new Date(b.date))[0]
  const urgency = nextExam ? (() => {
    const d = daysUntil(nextExam.date)
    if (d <= 7)  return { color: 'var(--red-400)',   label: 'Urgente' }
    if (d <= 21) return { color: 'var(--amber-400)', label: 'Em breve' }
    return { color: 'var(--green-500)', label: 'Com tempo' }
  })() : null

  const onTrackRows = subjects.length > 0 ? subjects.map(s => {
    const wGoal = weeklyTargets[s.key] !== undefined ? parseFloat(weeklyTargets[s.key]) : getTarget(s.key) / TOTAL_WEEKS
    return scoreSubject(s, sessions, exams, wGoal)
  }).sort((a, b) => b.score - a.score) : []

  const matrix    = loadMatrix()
  const allTasks  = rankTasks(todayGroups, todayExtraTasks, done, matrix, subjects)
  const recommendedTasks = recommendTasksByTime(allTasks, availableMinutes)
  const topTask = recommendedTasks.length > 0 ? recommendedTasks[topTaskIdx % recommendedTasks.length] : null

  // Daily study suggestion per subject — weekly-based
  // Distributes the weekly deficit over the remaining days of the week
  const DAYS_LEFT_IN_WEEK = (() => {
    const dow = TODAY.getDay() // 0=Sun, 1=Mon, ..., 6=Sat
    return dow === 0 ? 1 : (8 - dow)
  })()

  const dailySuggestions = (() => {
    if (subjects.length === 0) return []
    const monday = getMondayOfWeek(TODAY)
    const todayStr = TODAY.toDateString()
    return subjects.map(s => {
      const weeklyGoal = weeklyTargets[s.key] !== undefined
        ? parseFloat(weeklyTargets[s.key])
        : getTarget(s.key) / TOTAL_WEEKS
      if (!weeklyGoal || weeklyGoal <= 0) return null
      const subSessions = sessions.filter(x => x.subject === s.key)
      const doneThisWeekBeforeToday = subSessions
        .filter(x => new Date(x.date) >= monday && x.date !== todayStr)
        .reduce((a, b) => a + (b.hours || 0), 0)
      const doneToday = subSessions.filter(x => x.date === todayStr).reduce((a, b) => a + (b.hours || 0), 0)
      // Remaining weekly hours (deficit included), distributed over days left in the week
      const weeklyRemaining = Math.max(0, weeklyGoal - doneThisWeekBeforeToday)
      const dailyQuota = weeklyRemaining / DAYS_LEFT_IN_WEEK
      const rawStillNeeded = Math.max(0, dailyQuota - doneToday)
      const stillNeeded = parseFloat(rawStillNeeded.toFixed(1))
      return { ...s, doneToday: parseFloat(doneToday.toFixed(1)), dailyQuota: parseFloat(dailyQuota.toFixed(1)), stillNeeded, rawStillNeeded }
    }).filter(s => s && s.rawStillNeeded > 0.05).sort((a, b) => b.stillNeeded - a.stillNeeded)
  })()

  const [examScheduleVersion, setExamScheduleVersion] = useState(0)
  useEffect(() => {
    const updateSchedule = () => setExamScheduleVersion(version => version + 1)
    window.addEventListener('wsidnext-exam-schedule-updated', updateSchedule)
    return () => window.removeEventListener('wsidnext-exam-schedule-updated', updateSchedule)
  }, [])

  // Today's review summary mirrors the topics scheduled in the Exams calendar.
  const reviewDue = useMemo(() => {
    if (!settings?.examSeason) return []
    return getScheduledTopicsForDate().flatMap(topic => {
      const subject = subjects.find(item => item.name === topic.subject || item.key === topic.subject)
      return subject ? [{ ...topic, subjectName: subject.name, subjectEmoji: subject.emoji, subjectColor: subject.color }] : []
    })
  }, [subjects, settings?.examSeason, examScheduleVersion])

  // Hero suggestions (ranked list from utility)
  const suggestions = suggestNextSession({
    subjects, sessions, exams, weeklyTargets, mood,
    todaySchedule, done,
    getWeeklyGoal: getTarget,
    totalWeeks: TOTAL_WEEKS,
  })
  const safeIdx   = suggestions.length > 0 ? suggIdx % suggestions.length : 0
  const suggestion = suggestions[safeIdx] ?? null

  return (
    <div className="fade-in">
      <header className="dashboard-topbar">
        <div>
          <p className="dashboard-kicker">DIÁRIO DE BORDO</p>
          <h1>{greetingText()}</h1>
          <p>{TODAY.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <div className="dashboard-top-actions">
          <button className="btn btn-secondary" onClick={() => setShowSundayPlanning(value => !value)} aria-expanded={showSundayPlanning}>
            {weekPlan ? 'Replanear a semana' : 'Planear a semana'}
          </button>
        </div>
      </header>

      {showSundayPlanning && (
        <SundayPlanning onClose={() => { setShowSundayPlanning(false); setWeekPlan(loadCurrentWeekPlan()) }} />
      )}

      <div className="dashboard-summary">
        <div className="dashboard-summary-stat">
          <span>Esta semana</span>
          <strong>{weekHrs.toFixed(1)} h</strong>
        </div>
        {totalHrs > 0 && (
          <span className="dashboard-summary-stat">{totalHrs.toFixed(0)} h no total</span>
        )}
        {trendPct !== null && [0, 6].includes(TODAY.getDay()) && (
          <span className="dashboard-summary-stat">{trendDiff >= 0 ? '+' : ''}{trendDiff} h vs. semana passada</span>
        )}
        <button className="dashboard-summary-action" onClick={() => onNavigate('hours')}>Ver balanço →</button>
      </div>

      {suggestion || topTask ? (
        <section className="next-session">
          <div className="next-session-heading">
            <span>PRÓXIMA SESSÃO</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>Tenho</span>
              <select
                aria-label="Tempo disponível"
                value={availableMinutes}
                onChange={event => { setAvailableMinutes(Number(event.target.value)); setTopTaskIdx(0) }}
                style={{ border: '1px solid var(--gray-200)', borderRadius: 6, padding: '3px 6px', background: 'var(--white)', color: 'var(--gray-700)', font: 'inherit' }}
              >
                {[15, 30, 45, 60, 90, 120].map(minutes => <option key={minutes} value={minutes}>{minutes} min</option>)}
              </select>
            </label>
          </div>
          <div className="next-session-main">
            <div className="next-session-icon">{topTask?.subjectEmoji || suggestion?.emoji}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p
                className="next-session-title"
                onClick={() => !topTask && suggestion && onOpenCadeira?.(suggestion.key)}
                style={{ cursor: !topTask && suggestion && onOpenCadeira ? 'pointer' : 'default' }}
              >
                {topTask ? topTask.label : suggestion?.name}
              </p>
              <p className="next-session-meta">
                {topTask?.subjectName || suggestion?.name || 'Tarefa de hoje'}
                {topTask && matrix[topTask.id] ? ` · ${matrix[topTask.id]}` : ''}
                {topTask?.mins
                  ? topTask.mins <= availableMinutes
                    ? ` · ${topTask.mins} min, cabe no tempo disponível`
                    : ` · ${topTask.mins} min; aumenta o tempo disponível`
                  : topTask
                    ? ' · tarefa pendente de hoje'
                    : suggestion.reason ? ` · ${suggestion.reason}` : ''}
              </p>
            </div>
          </div>
          <div className="next-session-actions">
            <button
              className="btn btn-primary"
              onClick={() => {
                const prefillKey = topTask ? topTask.subjectKey : suggestion.key
                const prefillTitle = topTask ? topTask.label : suggestion.name
                localStorage.setItem('pomodoro-prefill', JSON.stringify({ subjectKey: prefillKey, title: prefillTitle }))
                onNavigate('hours')
              }}
            >
              Começar Pomodoro
            </button>
            {(recommendedTasks.length > 1 || (!topTask && suggestions.length > 1)) && (
              <button
                className="btn btn-secondary"
                onClick={() => {
                  if (recommendedTasks.length > 1) {
                    setTopTaskIdx(i => (i + 1) % recommendedTasks.length)
                  } else {
                    setSuggIdx(i => (i + 1) % suggestions.length)
                  }
                }}
              >
                <RotateCcw size={13} strokeWidth={2} />
                Outra sugestão
              </button>
            )}
          </div>
        </section>
      ) : (
        <div className="dashboard-empty-prompt">
          <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-400)', fontWeight: 500, marginBottom: 10 }}>
            Configura {getSubjectLabel(settings, 2).toLowerCase()} para começar
          </p>
          <button className="btn btn-secondary" onClick={() => onNavigate('settings')}>
            Ir para Definições
          </button>
        </div>
      )}

      {weekPlan && (
        <section className="weekly-plan">
          <div className="weekly-plan-heading">
            <span>Plano desta semana</span>
            <span>{weekPlan.date}</span>
          </div>
          {weekPlan.content.split('\n\n').filter(Boolean).map((section, i) => {
            const lines = section.split('\n')
            const title = lines[0]
            const body = lines.slice(1).join('\n')
            return (
              <div className="weekly-plan-row" key={i}>
                <strong>{title}</strong>
                {body && <p>{body}</p>}
              </div>
            )
          })}
        </section>
      )}

      {/* ── 3. PRÓXIMO EXAME ───────────────────────────────────────── */}
      {!nextExam && exams.length === 0 && subjects.length > 0 && (
        <button
          onClick={() => onNavigate('exams')}
          style={{
            width: '100%', marginBottom: 14, padding: '13px 18px',
            background: 'var(--gray-50)', border: '1.5px dashed var(--gray-200)',
            borderRadius: 'var(--r)', cursor: 'pointer', fontFamily: 'inherit',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            textAlign: 'left',
          }}
        >
          <span style={{ fontSize: 'var(--t-body)', color: 'var(--gray-500)', fontWeight: 600 }}>
            🎯 Que exames tens este semestre?
          </span>
          <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--rose-400)', flexShrink: 0 }}>
            + Adicionar →
          </span>
        </button>
      )}
      <InboxList />
      <UpcomingDeadlines onNavigate={onNavigate} />

      {nextExam && (
        <div className="exam-card" style={{ cursor: 'pointer', marginBottom: 14 }} onClick={() => onNavigate('exams')}>
          <div className="exam-countdown">
            <div className="exam-countdown-num" style={{ color: urgency.color }}>{daysUntil(nextExam.date)}</div>
            <div className="exam-countdown-label">dias</div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <p className="exam-info-title">{nextExam.subject}</p>
              <span className={`status-pill status-${daysUntil(nextExam.date) <= 7 ? 'red' : daysUntil(nextExam.date) <= 21 ? 'amber' : 'green'}`}>
                {urgency.label}
              </span>
            </div>
            <p className="exam-info-sub">
              {nextExam.type} · {new Date(nextExam.date).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' })} · Meta: {nextExam.minGrade}/20
            </p>
          </div>
          <ChevronRight size={16} color="var(--gray-300)" />
        </div>
      )}

      {/* ── 4. ON TRACK ────────────────────────────────────────────── */}
      {onTrackRows.length > 0 && (
        <div className="card dashboard-full" style={{ marginBottom: 14 }}>
          <div className="card-header">
            <span className="card-title">
              <Target size={14} style={{ display: 'inline', marginRight: 6 }} />
              Ritmo
            </span>
            <button onClick={() => onNavigate('hours')} style={{ fontSize: 'var(--t-caption)', color: 'var(--rose-400)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer' }}>
              Ver detalhes
            </button>
          </div>
          <div className="card-body" style={{ padding: '10px 20px' }}>
            {onTrackRows.map(s => {
              const pct = Math.min(100, s.tNow < 0.1 ? 100 : Math.round(s.hrs / s.tNow * 100))
              // Blend: quanto ainda falta HOJE para esta cadeira (da sugestão diária)
              const today = dailySuggestions.find(d => d.key === s.key)
              return (
                <div key={s.key} className="track-row">
                  <button
                    onClick={() => onOpenCadeira?.(s.key)}
                    title={`Ver página de ${s.name}`}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}
                  >
                    <span className="track-emoji">{s.emoji}</span>
                    <span className="track-name" style={{ textDecoration: 'underline', textDecorationColor: 'transparent', transition: 'text-decoration-color 0.15s' }}
                      onMouseEnter={e => e.target.style.textDecorationColor = 'var(--gray-400)'}
                      onMouseLeave={e => e.target.style.textDecorationColor = 'transparent'}
                    >{s.name}</span>
                  </button>
                  <div style={{ flex: 2, margin: '0 12px' }}>
                    <div className="progress-wrap">
                      <div className="progress-fill" style={{
                        width: `${pct}%`,
                        background: s.status === 'green' ? 'var(--green-400)' : s.status === 'amber' ? '#f59e0b' : 'var(--red-400)'
                      }} />
                    </div>
                  </div>
                  <span className={`status-pill status-${s.status}`} style={{ marginRight: 8 }}>
                    {trackIcon(s.status)}
                    {s.status === 'red' ? 'Em atraso' : s.status === 'amber' ? 'Atenção' : 'OK'}
                  </span>
                  {editTarget === s.key ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <input type="number" min="0.5" max="40" step="0.5" value={targetDraft}
                        onChange={e => setTargetDraft(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            const val = parseFloat(targetDraft)
                            if (!isNaN(val) && val > 0) {
                              const updated = { ...weeklyTargets, [s.key]: val }
                              setWeeklyTargets(updated)
                              localStorage.setItem('weekly-targets', JSON.stringify(updated))
                            }
                            setEditTarget(null)
                          }
                          if (e.key === 'Escape') setEditTarget(null)
                        }}
                        autoFocus
                        style={{ width: 46, fontSize: 'var(--t-caption)', border: '1px solid var(--rose-300)', borderRadius: 5, padding: '2px 4px', textAlign: 'center', fontFamily: 'inherit' }}
                      />
                      <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)' }}>h/sem</span>
                    </span>
                  ) : (
                    <span className="track-hours" title="Clica para editar meta semanal"
                      onClick={() => { setEditTarget(s.key); setTargetDraft(s.weeklyGoal.toFixed(1)) }}
                      style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.25 }}>
                      <span>{s.hrs.toFixed(1)}h / {s.weeklyGoal.toFixed(1)}h</span>
                      {today && today.stillNeeded > 0 && (
                        <span style={{ fontWeight: 800, color: today.stillNeeded >= 3 ? '#dc2626' : today.stillNeeded >= 1.5 ? '#d97706' : '#16a34a' }}>
                          hoje: {today.stillNeeded}h
                        </span>
                      )}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Widget "Para estar no ritmo hoje" fundida na widget Ritmo (blend) */}

      {/* ── 4c. REVISÕES ─────────────────────────────────────────── */}
      {reviewDue.length > 0 && (
        <div className="card dashboard-full" style={{ marginBottom: 14 }}>
          <div className="card-header">
            <span className="card-title">📖 Rever hoje</span>
            <button onClick={() => onNavigate('exams')} style={{ fontSize: 'var(--t-caption)', color: 'var(--rose-400)', fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer' }}>
              Ver tópicos →
            </button>
          </div>
          <div className="card-body" style={{ padding: '8px 20px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {reviewDue.slice(0, 3).map((t, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '1rem', flexShrink: 0 }}>{t.subjectEmoji}</span>
                <span style={{ flex: 1, fontSize: 'var(--t-body)', fontWeight: 600, color: 'var(--gray-700)' }}>{t.name}</span>
                <span style={{ fontSize: 'var(--t-caption)', fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: (t.subjectColor || '#e5e7eb') + '22', color: t.subjectColor || 'var(--gray-500)' }}>
                  {t.subjectName}
                </span>
              </div>
            ))}
            {reviewDue.length > 3 && (
              <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: '2px 0 0' }}>
                +{reviewDue.length - 3} mais agendados hoje
              </p>
            )}
          </div>
        </div>
      )}

    </div>
  )
}
