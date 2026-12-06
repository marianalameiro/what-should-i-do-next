import { Plus, Trash2 } from 'lucide-react'
import { DEFAULT_DEADLINE_TYPES } from '../utils/deadlineTypes'

export default function DeadlineTypesEditor({ settings, update, inputStyle, subHeadStyle }) {
  const dts = (Array.isArray(settings.deadlineTypes) && settings.deadlineTypes.length) ? settings.deadlineTypes : DEFAULT_DEADLINE_TYPES
  const setDts = next => update('deadlineTypes', next)
  return (
    <div>
      <p style={subHeadStyle}>TIPOS DE PRAZO</p>
      <div className="card">
        <div className="card-body">
          {dts.map((t, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <input type="text" style={{ ...inputStyle, flex: 1 }} value={t.name}
                onChange={e => setDts(dts.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 'var(--t-caption)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                <input type="checkbox" checked={!!t.assessment}
                  onChange={e => setDts(dts.map((x, j) => j === i ? { ...x, assessment: e.target.checked } : x))} />
                Conta como avaliação
              </label>
              <button className="btn btn-ghost" disabled={dts.length <= 1} onClick={() => setDts(dts.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
            </div>
          ))}
          <button className="btn btn-secondary" onClick={() => setDts([...dts, { name: 'Novo tipo', assessment: false }])}><Plus size={13} /> Adicionar tipo</button>
          <p style={{ fontSize: 'var(--t-caption)', color: 'var(--gray-400)', marginTop: 8 }}>
            Os tipos que contam como avaliação têm nota e peso, entram nas contagens de dias e nos avisos. Os prazos já criados mantêm o nome do tipo que tinham.
          </p>
        </div>
      </div>
    </div>
  )
}
