function dateKey(date = new Date()) {
  if (typeof date === 'string') return date
  const value = new Date(date)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
}

function dateFromKey(key) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function daysBetween(start, end) {
  return Math.round((end - start) / 86400000)
}

function readSchedule() {
  try {
    const saved = JSON.parse(localStorage.getItem('exam-schedule') || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch {
    return {}
  }
}

export function getScheduledTopicsForDate(date = new Date()) {
  const topics = readSchedule()[dateKey(date)]
  return Array.isArray(topics) ? topics : []
}

export function markScheduledTopicReviewed(date, topic) {
  const key = dateKey(date)
  const schedule = readSchedule()
  const current = Array.isArray(schedule[key]) ? schedule[key] : []
  const remaining = current.filter(item => {
    if (String(item.id) !== String(topic.id)) return true
    return item.subject && topic.subject && item.subject !== topic.subject
  })
  const next = { ...schedule, [key]: remaining }
  localStorage.setItem('exam-schedule', JSON.stringify(next))
  window.dispatchEvent(new CustomEvent('wsidnext-exam-schedule-updated', { detail: { date: key } }))
  return remaining
}

export function distributeTopics({ topics, subject, subjectKey = subject, today = new Date(), examDate, schedule = {} }) {
  const start = new Date(today)
  start.setHours(0, 0, 0, 0)
  const exam = examDate ? dateFromKey(examDate) : null
  const daysUntilExam = exam ? Math.max(0, daysBetween(start, exam)) : null
  const lastStudyDay = exam ? Math.max(0, daysUntilExam - 1) : 14
  const allowedSubjects = new Set([subject, subjectKey].filter(Boolean))
  const next = {}

  Object.entries(schedule && typeof schedule === 'object' ? schedule : {}).forEach(([date, entries]) => {
    const retained = (Array.isArray(entries) ? entries : []).filter(item =>
      item.source !== 'auto' || !allowedSubjects.has(item.subject)
    )
    if (retained.length) next[date] = retained
  })

  const loads = Array.from({ length: lastStudyDay + 1 }, (_, offset) => {
    const date = dateKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset))
    return (next[date] || []).length
  })
  const confidenceRank = { unknown: 0, little: 1, good: 2, great: 3 }
  const intervalsFor = confidence => {
    if (confidence === 'unknown') return [0, 1, 3, lastStudyDay]
    if (confidence === 'little') return [0, Math.round(lastStudyDay / 2), lastStudyDay]
    if (confidence === 'good') return [0, lastStudyDay]
    return [Math.round(lastStudyDay / 2)]
  }
  const orderedTopics = (Array.isArray(topics) ? topics : []).filter(topic => topic && typeof topic === 'object').slice().sort((a, b) => {
    const rank = (confidenceRank[a.confidence] ?? 0) - (confidenceRank[b.confidence] ?? 0)
    if (rank) return rank
    const lastA = a.lastReviewed ? new Date(a.lastReviewed).getTime() : 0
    const lastB = b.lastReviewed ? new Date(b.lastReviewed).getTime() : 0
    return lastA - lastB
  })

  let count = 0
  orderedTopics.forEach(topic => {
    const confidence = confidenceRank[topic.confidence] === undefined ? 'unknown' : topic.confidence
    const usedOffsets = new Set()
    intervalsFor(confidence).forEach((idealOffset, repetitionIndex) => {
      const candidates = loads
        .map((load, offset) => ({ load, offset }))
        .filter(({ offset }) => !usedOffsets.has(offset))
        .sort((a, b) => {
          const scoreA = Math.abs(a.offset - Math.min(idealOffset, lastStudyDay)) * 2 + a.load
          const scoreB = Math.abs(b.offset - Math.min(idealOffset, lastStudyDay)) * 2 + b.load
          return scoreA - scoreB || a.offset - b.offset
        })
      const chosen = candidates[0]
      if (!chosen) return

      const date = dateKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + chosen.offset))
      const entries = next[date] || []
      const alreadyScheduled = entries.some(item =>
        String(item.id) === String(topic.id) && (!item.subject || item.subject === subject)
      )
      if (alreadyScheduled) {
        usedOffsets.add(chosen.offset)
        return
      }

      next[date] = [...entries, { ...topic, subject, source: 'auto', repetition: repetitionIndex + 1 }]
      usedOffsets.add(chosen.offset)
      loads[chosen.offset] += 1
      count += 1
    })
  })

  return {
    schedule: next,
    count,
    days: Object.keys(next).filter(date => next[date].some(item => item.source === 'auto' && allowedSubjects.has(item.subject))).length,
  }
}
