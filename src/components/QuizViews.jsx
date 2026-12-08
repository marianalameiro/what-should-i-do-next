import { useState } from 'react'
import { resolveNotebookEntry, weeklyQuizStats } from '../lib/quizImport'
import { getSubjectLabel } from '../utils/subjectLabels'

// Caderno de erros de uma cadeira (para a página da cadeira).
export function ErrorNotebook({ subjectKey }) {
  const [, bump] = useState(0)
  let all = []
  try { all = JSON.parse(localStorage.getItem('error-notebook')) || [] } catch {}
  const items = all.filter(e => e.subjectKey === subjectKey && !e.resolved).sort((a, b) => b.date.localeCompare(a.date))
  if (items.length === 0) return null
  return (
    <div style={{ marginBottom: 24 }}>
      <h2 style={{ fontSize: 'var(--t-body)', fontWeight: 800, color: 'var(--gray-700)', marginBottom: 10 }}>📕 Caderno de erros · {items.length}</h2>
      {items.map(e => (
        <div key={e.id} onClick={() => { resolveNotebookEntry(e.id); bump(n => n + 1) }}
          style={{ padding: '8px 0', borderBottom: '1px solid var(--gray-100)', cursor: 'pointer' }}>
          <p style={{ margin: 0, fontSize: 'var(--t-body)', fontWeight: 600, color: 'var(--gray-800)' }}>
            {e.kind === 'duvida' ? '❓ ' : ''}{e.topicName}{e.question ? ` · ${e.question}` : ''}
          </p>
          <p style={{ margin: '2px 0 0', fontSize: 'var(--t-caption)', color: 'var(--gray-500)' }}>
            {e.kind === 'duvida' ? e.text : `Respondeste: ${e.answered || '—'} · Certa: ${e.right || '—'}`}
          </p>
        </div>
      ))}
      <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginTop: 6 }}>Clica numa entrada quando já a percebeste.</p>
    </div>
  )
}

// Alarga o período de análise se não houver erros frequentes recentes para a matéria.
export function WeeklyQuizStats({ settings }) {
  const subjects = (settings?.subjects || []).filter(subject => !subject.closed)
  const [selectedKey, setSelectedKey] = useState(subjects[0]?.key || '')
  const selected = subjects.find(subject => subject.key === selectedKey) || subjects[0]
  if (!selected) return null
  const ranges = [7, 14, 30].map(days => ({ days, stats: weeklyQuizStats(new Date(), days) }))
  const selectedRange = ranges.find(({ stats }) => stats.worst.some(topic => topic.subject?.key === selected.key)) || ranges[2]
  const { days, stats: s } = selectedRange
  const worst = s.worst.filter(topic => topic.subject?.key === selected.key).slice(0, 5)
  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-header" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 12 }}>
        <span className="card-title">Onde mais erras · últimos {days} dias</span>
        <div role="tablist" aria-label={getSubjectLabel(settings, 2)} style={{ display: 'flex', gap: 6, overflowX: 'auto', width: '100%', paddingBottom: 2 }}>
          {subjects.map(subject => (
            <button key={subject.key} role="tab" aria-selected={selected.key === subject.key}
              onClick={() => setSelectedKey(subject.key)}
              style={{
                flexShrink: 0, border: `1px solid ${selected.key === subject.key ? subject.color : 'var(--gray-200)'}`,
                borderRadius: 999, background: selected.key === subject.key ? `${subject.color}30` : 'var(--white)',
                color: selected.key === subject.key ? subject.textColor : 'var(--gray-500)',
                fontFamily: 'inherit', fontSize: 'var(--t-caption)', fontWeight: 700, padding: '5px 10px', cursor: 'pointer',
              }}>
              {subject.emoji} {subject.name}
            </button>
          ))}
        </div>
      </div>
      <div className="card-body">
        {s.quizzes === 0 ? (
          <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0 }}>Ainda não há quizzes registados nos últimos {days} dias.</p>
        ) : worst.length === 0 ? (
          <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0 }}>Sem erros frequentes em {selected.name} nos últimos {days} dias.</p>
        ) : worst.map(topic => (
          <div key={`${topic.subject?.key}-${topic.name}`} style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--gray-100)' }}>
            <span style={{ flex: 1, fontSize: 'var(--t-body)', color: 'var(--gray-800)' }}>{topic.name}</span>
            <span style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-500)' }}>{topic.correct}/{topic.done} certas</span>
          </div>
        ))}
      </div>
    </div>
  )
}
