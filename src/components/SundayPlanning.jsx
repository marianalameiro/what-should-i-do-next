import { useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { buildWeeklyStudySchedule } from '../utils/weeklyStudySchedule'

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}

function getWeekContext() {
  const settings = read('user-settings', {})
  const sessions = read('study-sessions', [])
  const exams = read('exams', [])
  const monday = new Date()
  monday.setHours(0, 0, 0, 0)
  monday.setDate(monday.getDate() - (monday.getDay() || 7) + 1)

  const weekSessions = sessions.filter(session => new Date(session.date) >= monday)
  const weekHours = weekSessions.reduce((total, session) => total + (Number(session.hours) || 0), 0)
  const weeklyTargets = read('weekly-targets', {})
  const targetHours = Object.values(weeklyTargets).reduce((total, value) => total + (Number(value) || 0), 0)
  const subjectHours = {}
  weekSessions.forEach(session => {
    subjectHours[session.subject] = (subjectHours[session.subject] || 0) + (Number(session.hours) || 0)
  })
  const subjects = (settings.subjects || []).filter(subject => !subject.closed)
    .map(subject => ({ ...subject, weekHours: subjectHours[subject.key] || subjectHours[subject.name] || 0 }))
    .sort((a, b) => a.weekHours - b.weekHours)
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const upcomingExams = exams
    .filter(exam => exam.date && !exam.actualGrade)
    .map(exam => ({ ...exam, days: Math.round((new Date(`${exam.date}T12:00:00`) - today) / 86400000) }))
    .filter(exam => exam.days >= 0 && exam.days <= 21)
    .sort((a, b) => a.days - b.days)

  return { settings, weekHours, targetHours, subjects, upcomingExams }
}

function buildQuestions(context) {
  const custom = read('weekly-review-questions', {})
  const make = (id, prompt, options, dataDrivenOptions = false) => ({
    id,
    prompt: custom[id]?.prompt?.trim() || prompt,
    options: !dataDrivenOptions && Array.isArray(custom[id]?.options) && custom[id].options.length
      ? custom[id].options
      : options,
  })
  const behind = context.targetHours > 0 && context.weekHours < context.targetHours * 0.7
  const questions = [
    make('progress',
      behind ? 'O que mais dificultou o teu estudo esta semana?' : 'Como queres manter o ritmo na próxima semana?',
      behind
        ? ['Faltou tempo', 'Tive dificuldade em começar', 'Distraí-me', 'A meta estava demasiado alta']
        : ['Manter o ritmo', 'Estudar em blocos mais curtos', 'Fazer mais revisões', 'Reservar mais pausas']),
  ]
  if (context.subjects.length > 0) {
    const options = context.subjects.slice(0, 6).map(subject => subject.name)
    questions.push(make('subject', 'Que matéria merece mais atenção?', options, true))
  }
  if (context.upcomingExams.length > 0) {
    const exam = context.upcomingExams[0]
    questions.push(make('priority', `Qual é a prioridade até ${exam.subject} (${exam.days === 0 ? 'hoje' : `daqui a ${exam.days} dias`})?`, [
      `Preparar ${exam.subject}`,
      'Rever matérias mais difíceis',
      'Dividir o tempo entre todas',
    ]))
  } else {
    questions.push(make('priority', 'O que queres priorizar na próxima semana?', [
      'Avançar matéria nova',
      'Consolidar o que já estudei',
      'Pôr tarefas em atraso em dia',
    ]))
  }
  questions.push(make('pace', 'Que carga de estudo te parece realista?', ['Leve', 'Equilibrada', 'Intensa']))
  return questions
}

function saveWeeklyPlan(plan) {
  const plans = read('weekly-plans', [])
  const safePlans = Array.isArray(plans) ? plans : []
  localStorage.setItem('weekly-plans', JSON.stringify([plan, ...safePlans].slice(0, 10)))
  const reviews = read('weekly-reviews', [])
  const safeReviews = Array.isArray(reviews) ? reviews : []
  localStorage.setItem('weekly-reviews', JSON.stringify([{
    id: plan.id,
    source: 'questionnaire',
    createdAt: plan.createdAt,
    date: plan.date,
    weekHours: plan.weekH,
    answers: plan.answers,
    questions: plan.questions,
    content: plan.content,
  }, ...safeReviews].slice(0, 52)))
}

function createPlan(context, questions, answers) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const weekStart = new Date(today)
  weekStart.setDate(today.getDate() + ((8 - today.getDay()) % 7 || 7))
  const protectedDay = context.settings.protectedDay == null ? null : Number(context.settings.protectedDay)
  const weeklyLimits = context.settings.weeklyAreaHours || {}
  const pace = questions.find(question => question.id === 'pace')
  const paceIndex = Math.max(0, pace?.options.indexOf(answers.pace) ?? 1)
  const sessionsPerDay = paceIndex === 0 ? 1 : paceIndex === 1 ? 2 : 3
  const { days } = buildWeeklyStudySchedule({
    subjects: context.subjects,
    firstSubjectName: answers.subject,
    weeklyLimits,
    protectedDay,
    sessionsPerDay,
    weekStart,
  })
  const dayLines = days.map(day => day.protected
    ? `${day.label}: dia protegido, sem blocos de estudo sugeridos`
    : `${day.label}: ${day.subjects.length ? day.subjects.join(' · ') : 'tarefas pessoais ou revisão leve'}`)

  const targetCopy = context.targetHours > 0
    ? `Esta semana fizeste ${context.weekHours.toFixed(1)}h de ${context.targetHours.toFixed(1)}h previstas.`
    : `Esta semana estudaste ${context.weekHours.toFixed(1)}h.`
  return [
    `🎯 FOCO DA SEMANA\n${answers.subject || 'Manter um ritmo sustentável'} · ${answers.priority}.`,
    `📅 PLANO POR DIA\n${dayLines.join('\n')}`,
    `🧭 AJUSTE\n${answers.progress} · Ritmo escolhido: ${answers.pace}. ${targetCopy}`,
  ].join('\n\n')
}

export function SundayPlanning({ onClose }) {
  const context = getWeekContext()
  const questions = buildQuestions(context)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState({})
  const [plan, setPlan] = useState(null)
  const [error, setError] = useState('')
  const current = questions[step]
  const allAnswered = questions.every(question => answers[question.id])

  const generate = () => {
    try {
      const content = createPlan(context, questions, answers)
      const createdAt = Date.now()
      const newPlan = {
        id: createdAt,
        createdAt,
        date: new Date().toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', year: 'numeric' }),
        answers,
        questions: questions.map(question => ({ prompt: question.prompt, answer: answers[question.id] })),
        content,
        weekH: context.weekHours,
      }
      saveWeeklyPlan(newPlan)
      setPlan(content)
      setError('')
    } catch (reason) {
      setError(`Não foi possível guardar o plano: ${reason.message || 'erro desconhecido'}`)
    }
  }

  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="card-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <p style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--gray-800)', margin: 0 }}>🗓️ Planeamento semanal</p>
          <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: '2px 0 0' }}>
            {context.weekHours.toFixed(1)}h estudadas esta semana{context.targetHours > 0 ? ` · meta ${context.targetHours.toFixed(1)}h` : ''}
          </p>
        </div>
        <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--gray-400)' }}><X size={18} /></button>
      </div>
      <div className="card-body">
          {plan ? (
            <>
              {plan.split('\n\n').map(section => {
                const [title, ...body] = section.split('\n')
                return (
                  <div key={title} style={{ background: 'var(--gray-50)', border: '1px solid var(--gray-100)', borderRadius: 'var(--r)', padding: '12px 14px', marginBottom: 10 }}>
                    <p style={{ fontWeight: 800, fontSize: 'var(--t-body)', color: 'var(--gray-800)', marginBottom: 5 }}>{title}</p>
                    <p style={{ fontSize: 'var(--t-body)', lineHeight: 1.6, color: 'var(--gray-600)', margin: 0, whiteSpace: 'pre-wrap' }}>{body.join('\n')}</p>
                  </div>
                )
              })}
              <button className="btn btn-primary" onClick={onClose} style={{ width: '100%', justifyContent: 'center', marginTop: 8 }}>Fechar e começar a semana</button>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 4, marginBottom: 20 }}>
                {questions.map((question, index) => <div key={question.id} style={{ flex: 1, height: 4, borderRadius: 50, background: index <= step ? 'var(--accent-400)' : 'var(--gray-100)' }} />)}
              </div>
              <p style={{ fontSize: 'var(--t-caption)', fontWeight: 700, color: 'var(--accent-500)', marginBottom: 6 }}>{step + 1}/{questions.length}</p>
              <p style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gray-800)', marginBottom: 14, lineHeight: 1.4 }}>{current.prompt}</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                {current.options.map(option => {
                  const selected = answers[current.id] === option
                  return (
                    <button key={option} onClick={() => setAnswers(previous => ({ ...previous, [current.id]: option }))}
                      style={{ width: '100%', textAlign: 'left', padding: '10px 12px', borderRadius: 'var(--r)', border: `1.5px solid ${selected ? 'var(--accent-400)' : 'var(--gray-200)'}`, background: selected ? 'var(--accent-50)' : 'var(--white)', color: selected ? 'var(--accent-500)' : 'var(--gray-700)', fontFamily: 'inherit', fontSize: 'var(--t-body)', fontWeight: selected ? 700 : 500, cursor: 'pointer' }}>
                      {option}
                    </button>
                  )
                })}
              </div>
              {error && <p role="alert" style={{ color: 'var(--red-500)', fontSize: 'var(--t-caption)', marginBottom: 12 }}>{error}</p>}
              <div style={{ display: 'flex', gap: 8 }}>
                {step > 0 && <button className="btn btn-secondary" onClick={() => setStep(index => index - 1)}><ChevronLeft size={14} /> Anterior</button>}
                {step < questions.length - 1 ? (
                  <button className="btn btn-primary" onClick={() => setStep(index => index + 1)} disabled={!answers[current.id]} style={{ flex: 1, justifyContent: 'center' }}>Seguinte <ChevronRight size={14} /></button>
                ) : (
                  <button className="btn btn-primary" onClick={generate} disabled={!allAnswered} style={{ flex: 1, justifyContent: 'center' }}>Criar plano com base nas respostas</button>
                )}
              </div>
            </>
          )}
      </div>
    </div>
  )
}
