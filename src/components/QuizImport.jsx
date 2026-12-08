import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { analyseQuiz, commitQuiz, buildPrompt } from '../lib/quizImport'

const LABEL = { unknown: 'Não sei', little: 'Sei pouco', good: 'Sei bem', great: 'Sei muito bem' }

export default function QuizImport() {
  const [expanded, setExpanded] = useState(false)
  const [text, setText] = useState('')
  const [an, setAn] = useState(null)
  const [accepted, setAccepted] = useState({})
  const [acceptedNew, setAcceptedNew] = useState({})
  const [msg, setMsg] = useState('')

  const analyse = () => {
    const a = analyseQuiz(text)
    setAn(a); setMsg('')
    setExpanded(true)
    setAccepted(Object.fromEntries((a.suggestions || []).map(s => [String(s.topicId), true])))
    setAcceptedNew(Object.fromEntries((a.newTopics || []).map(n => [n.name, true])))
  }
  const save = () => {
    const r = commitQuiz(an, Object.keys(accepted).filter(k => accepted[k]), Object.keys(acceptedNew).filter(k => acceptedNew[k]))
    setMsg(`Guardado · ${r.errors} erro(s) no caderno, ${r.doubts} dúvida(s), ${r.reviews} tópico(s) com revisões agendadas${r.added ? `, ${r.added} tópico(s) novo(s)` : ''}.`)
    setText(''); setAn(null)
  }
  const note = { fontSize: 'var(--t-caption)', color: 'var(--gray-500)', margin: 0 }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <button type="button" className="card-header" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
        style={{ width: '100%', background: 'transparent', border: 0, textAlign: 'left', cursor: 'pointer' }}>
        <span className="card-title">📝 Colar resultado do quiz</span>
        {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {expanded && <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <textarea className="form-input" rows={3} value={text} placeholder="Cola aqui o bloco QUIZ do Gemini"
          onChange={e => { setText(e.target.value); setAn(null); setMsg('') }} style={{ fontFamily: 'inherit', resize: 'vertical' }} />
        <div style={{ display: 'flex', gap: 8 }}>
          {!an && <button className="btn btn-primary" disabled={!text.trim()} onClick={analyse}>Ler</button>}
          <button className="btn btn-ghost" onClick={() => { navigator.clipboard.writeText(buildPrompt()); setMsg('Prompt copiado. Cola-o no Gemini depois do quiz.') }}>Copiar prompt para o Gemini</button>
        </div>
        {msg && <p style={note}>{msg}</p>}
        {an && !an.ok && <p style={{ ...note, color: 'var(--red-500)' }}>{an.error}</p>}
        {an?.ok && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={{ fontSize: 'var(--t-body)', color: 'var(--gray-800)', margin: 0 }}>
              {an.subject.emoji} <b>{an.subject.name}</b> · {an.parsed.certas}/{an.parsed.feitas} certas ·
              {' '}{an.parsed.erros.length} erro(s) · {an.parsed.duvidas.length} dúvida(s)
            </p>
            {an.unmatched.length > 0 && (
              <p style={{ ...note, color: 'var(--gray-400)' }}>
                Tópicos que não existem na cadeira (ficam no caderno, sem revisão): {an.unmatched.join(', ')}
              </p>
            )}
            {an.suggestions.map(s => (
              <label key={s.topicId} style={{ display: 'flex', gap: 8, ...note, cursor: 'pointer' }}>
                <input type="checkbox" checked={!!accepted[String(s.topicId)]}
                  onChange={e => setAccepted({ ...accepted, [String(s.topicId)]: e.target.checked })} />
                Passar “{s.name}” para {LABEL[s.to]} ({s.why})
              </label>
            ))}
            {an.newTopics.map(n => (
              <label key={n.name} style={{ display: 'flex', gap: 8, ...note, cursor: 'pointer' }}>
                <input type="checkbox" checked={!!acceptedNew[n.name]}
                  onChange={e => setAcceptedNew({ ...acceptedNew, [n.name]: e.target.checked })} />
                Acrescentar o tópico novo “{n.name}” ({LABEL[n.to]})
              </label>
            ))}
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" onClick={save}>Guardar</button>
              <button className="btn btn-ghost" onClick={() => setAn(null)}>Cancelar</button>
            </div>
          </div>
        )}
      </div>}
    </div>
  )
}
