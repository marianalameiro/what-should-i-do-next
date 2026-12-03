// Tipos de prazo configuráveis. "assessment" = conta como avaliação (notas, horas de estudo, avisos).
export const DEFAULT_DEADLINE_TYPES = [
  { name: 'Exame', assessment: true },
  { name: 'Teste', assessment: true },
  { name: 'Mini-teste', assessment: true },
  { name: 'Apresentação', assessment: false },
]

export function getDeadlineTypes() {
  try {
    const s = JSON.parse(localStorage.getItem('user-settings'))
    const t = s && s.deadlineTypes
    if (Array.isArray(t) && t.length > 0) return t.filter(x => x && x.name)
  } catch {}
  return DEFAULT_DEADLINE_TYPES
}

export const getEventTypeNames = () => getDeadlineTypes().map(t => t.name)
export const getAssessmentTypeNames = () => getDeadlineTypes().filter(t => t.assessment).map(t => t.name)
