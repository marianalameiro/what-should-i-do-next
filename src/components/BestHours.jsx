import { useState } from 'react'
import { analyseHours } from '../lib/bestHours'

const fmt = n => n.toFixed(1).replace('.', ',')
const range = w => `${w.from}h–${w.to}h`
const join = list => list.map(range).join(' e ')

const row = { display: 'flex', alignItems: 'baseline', gap: 12 }
const label = { width: 22, fontSize: '1.1rem', flexShrink: 0 }
const main = { fontSize: 'var(--t-body)', color: 'var(--gray-800)', margin: 0, lineHeight: 1.5 }
const sub = { fontSize: 'var(--t-caption)', color: 'var(--gray-400)', margin: 0, lineHeight: 1.5 }

// Dica curta, para usar em qualquer página (ex.: Horário).
export function BestHoursTip() {
  const a = analyseHours()
  if (!a.clear) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, margin: '0 0 20px' }}>
      <div style={row}>
        <span style={label}>🔥</span>
        <p style={main}><b>Tarefas difíceis</b> · {join(a.best)}</p>
      </div>
      <div style={row}>
        <span style={label}>🌿</span>
        <p style={main}><b>Tarefas leves e revisões</b> · {join(a.worst)}</p>
      </div>
    </div>
  )
}

// Cartão das Estatísticas: o essencial à vista, o detalhe a pedido.
export default function BestHours() {
  const [open, setOpen] = useState(false)
  const a = analyseHours()

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-header"><span className="card-title">⏰ Melhores horas para estudar</span></div>
      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {!a.ready && (
          <p style={sub}>Ainda há poucos dados por hora ({a.used} sessões com humor e hora). O padrão aparece com mais sessões.</p>
        )}
        {a.ready && !a.clear && (
          <p style={sub}>Ainda não há um padrão claro: o teu humor é parecido a todas as horas.</p>
        )}
        {a.clear && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={row}>
                <span style={label}>🔥</span>
                <p style={main}><b>Tarefas difíceis</b> · {join(a.best)}</p>
              </div>
              <div style={row}>
                <span style={label}>🌿</span>
                <p style={main}><b>Tarefas leves e revisões</b> · {join(a.worst)}</p>
              </div>
            </div>
            <p style={sub}>Com base em {a.used} sessões. É uma tendência, não uma certeza.</p>

            <button onClick={() => setOpen(v => !v)}
              style={{ alignSelf: 'flex-start', background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', fontSize: 'var(--t-caption)', fontWeight: 600, color: 'var(--gray-500)' }}>
              {open ? 'Esconder detalhe' : 'Ver detalhe'}
            </button>

            {open && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {a.reliable.map(w => (
                  <div key={w.from} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ width: 64, fontSize: 'var(--t-caption)', fontWeight: 600, color: 'var(--gray-700)' }}>{range(w)}</span>
                    <div className="progress-wrap" style={{ flex: 1, height: 8 }}>
                      <div className="progress-fill" style={{ width: `${(w.avg - 1) / 3 * 100}%`, height: '100%', background: 'var(--rose-300)' }} />
                    </div>
                    <span style={{ ...sub, minWidth: 96, textAlign: 'right' }}>{fmt(w.avg)} · {w.n} sess.</span>
                  </div>
                ))}
                <p style={sub}>Humor de 1 (cansada) a 4 (flow), pela hora a que começaste.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
