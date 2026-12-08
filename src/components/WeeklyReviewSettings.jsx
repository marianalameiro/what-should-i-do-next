import { useState } from 'react'

const QUESTION_DEFAULTS = {
  progress: {
    prompt: 'O que mais dificultou o teu estudo esta semana?',
    options: ['Faltou tempo', 'Tive dificuldade em começar', 'Distraí-me', 'A meta estava demasiado alta'],
  },
  subject: {
    prompt: 'Que matéria merece mais atenção?',
    options: [],
  },
  priority: {
    prompt: 'O que queres priorizar na próxima semana?',
    options: ['Avançar matéria nova', 'Consolidar o que já estudei', 'Pôr tarefas em atraso em dia'],
  },
  pace: {
    prompt: 'Que carga de estudo te parece realista?',
    options: ['Leve', 'Equilibrada', 'Intensa'],
  },
}

function readQuestions() {
  try {
    const saved = JSON.parse(localStorage.getItem('weekly-review-questions') || 'null')
    return { ...QUESTION_DEFAULTS, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) }
  } catch {
    return QUESTION_DEFAULTS
  }
}

export default function WeeklyReviewSettings() {
  const [questionSettings, setQuestionSettings] = useState(readQuestions)

  const saveQuestion = (id, field, value) => {
    const next = {
      ...questionSettings,
      [id]: { ...questionSettings[id], [field]: value },
    }
    setQuestionSettings(next)
    localStorage.setItem('weekly-review-questions', JSON.stringify(next))
  }

  return (
    <section className="card">
      <div className="card-header"><span className="card-title">Revisão semanal</span></div>
      <div className="card-body">
        <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-500)', margin: '0 0 14px' }}>
          Personaliza as perguntas e opções de escolha múltipla. A pergunta sobre matérias usa automaticamente as menos estudadas na semana.
        </p>
        {Object.entries(QUESTION_DEFAULTS).map(([id, defaults]) => (
          <div key={id} style={{ marginBottom: 16 }}>
            <label className="form-label" htmlFor={`question-${id}`}>{id === 'subject' ? 'Foco por matéria' : defaults.prompt}</label>
            <input id={`question-${id}`} className="form-input" value={questionSettings[id]?.prompt || defaults.prompt}
              onChange={event => saveQuestion(id, 'prompt', event.target.value)} />
            {id === 'subject' ? (
              <p style={{ color: 'var(--gray-400)', fontSize: 'var(--t-caption)', margin: '5px 0 0' }}>As opções são preenchidas com os dados de estudo de cada semana.</p>
            ) : (
              <textarea className="form-input" rows={3} style={{ marginTop: 7, resize: 'vertical' }}
                aria-label={`Opções: ${defaults.prompt}`}
                value={(questionSettings[id]?.options || defaults.options).join('\n')}
                onChange={event => saveQuestion(id, 'options', event.target.value.split('\n').map(option => option.trim()).filter(Boolean))}
                placeholder="Uma opção por linha" />
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
