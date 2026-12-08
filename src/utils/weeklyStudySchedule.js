const DAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado']

export function buildWeeklyStudySchedule({
  subjects,
  firstSubjectName,
  weeklyLimits = {},
  protectedDay = null,
  sessionsPerDay = 2,
  weekStart,
}) {
  const availableSubjects = Array.isArray(subjects) ? subjects : []
  const firstSubject = availableSubjects.find(subject => subject.name === firstSubjectName) || availableSubjects[0]
  const subjectOrder = firstSubject
    ? [firstSubject, ...availableSubjects.filter(subject => subject.key !== firstSubject.key)]
    : []
  const plannedHours = {}
  const days = []
  const hasProtectedDay = protectedDay !== null && protectedDay !== undefined && protectedDay !== ''
    && [0, 1, 2, 3, 4, 5, 6].includes(Number(protectedDay))

  for (let offset = 0; offset < 7; offset++) {
    const date = new Date(weekStart)
    date.setDate(date.getDate() + offset)
    const day = { date, label: DAYS[date.getDay()], protected: hasProtectedDay && date.getDay() === Number(protectedDay), subjects: [] }

    if (!day.protected) {
      for (let index = 0; index < sessionsPerDay; index++) {
        const subject = subjectOrder.find(item => {
          const limit = Number(weeklyLimits[item.key]) || 0
          return limit <= 0 || (plannedHours[item.key] || 0) + 1 <= limit
        })
        if (!subject) break
        day.subjects.push(subject.name)
        plannedHours[subject.key] = (plannedHours[subject.key] || 0) + 1
        subjectOrder.push(subjectOrder.shift())
      }
    }

    days.push(day)
  }

  return { days, plannedHours }
}
