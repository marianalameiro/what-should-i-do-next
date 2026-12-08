import ICAL from 'ical.js'

const MAX_OCCURRENCES_PER_EVENT = 20000

const pad = value => String(value).padStart(2, '0')
const formatDate = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

function formatICalDate(time) {
  if (time.isDate) {
    return `${time.year}-${pad(time.month)}-${pad(time.day)}`
  }
  return formatDate(time.toJSDate())
}

function formatICalTime(time) {
  if (time.isDate) return null
  const date = time.toJSDate()
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function dateOffset(date, days) {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return formatDate(next)
}

function isCancelled(event) {
  return String(event.component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED'
}

function eventToEntry(event, startDate, endDate, uid) {
  if (isCancelled(event)) return null

  const startTime = formatICalTime(startDate)
  return {
    id: `gcal-${encodeURIComponent(uid || 'event')}-${formatICalDate(startDate)}-${startTime || 'all-day'}`,
    date: formatICalDate(startDate),
    title: event.summary || 'Sem título',
    description: event.description || '',
    location: event.location || '',
    startTime,
    endTime: formatICalTime(endDate),
  }
}

export function normalizeGoogleCalendarUrl(value) {
  const raw = String(value || '').trim().replace(/^webcal:/i, 'https:')
  let parsed
  try {
    parsed = new URL(raw)
  } catch {
    throw new Error('Introduz um URL iCal válido do Google Calendar.')
  }

  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'calendar.google.com' ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    !/^\/calendar\/ical\/.+\/basic\.ics$/i.test(parsed.pathname)
  ) {
    throw new Error('Usa o endereço iCal secreto do Google Calendar.')
  }
  return parsed.href
}

export function parseICS(text, range = {}) {
  let root
  try {
    root = new ICAL.Component(ICAL.parse(text))
  } catch {
    throw new Error('O conteúdo recebido não é um calendário iCal válido.')
  }
  root.getAllSubcomponents('vtimezone').forEach(timezone => ICAL.TimezoneService.register(timezone))

  const now = new Date()
  const rangeStart = range.from || dateOffset(now, -365)
  const rangeEnd = range.to || dateOffset(now, 1095)
  const entries = []

  for (const component of root.getAllSubcomponents('vevent')) {
    const event = new ICAL.Event(component)
    if (event.isRecurrenceException() || isCancelled(event) || !event.startDate) continue

    const addOccurrence = (occurrence, details) => {
      const start = details?.startDate || occurrence
      const end = details?.endDate || event.endDate
      const startKey = formatICalDate(start)
      const endKey = formatICalDate(end)
      if (startKey > rangeEnd || endKey < rangeStart) return

      const item = details?.item || event
      const entry = eventToEntry(item, start, end, event.uid)
      if (entry) entries.push(entry)
    }

    if (!event.isRecurring()) {
      addOccurrence(event.startDate, { startDate: event.startDate, endDate: event.endDate })
      continue
    }

    const iterator = event.iterator()
    let count = 0
    let occurrence
    while ((occurrence = iterator.next()) && count < MAX_OCCURRENCES_PER_EVENT) {
      count += 1
      const details = event.getOccurrenceDetails(occurrence)
      if (formatICalDate(details.startDate) > rangeEnd) break
      addOccurrence(occurrence, details)
    }
  }

  return entries
}

async function fetchICSUrl(url) {
  const normalized = normalizeGoogleCalendarUrl(url)
  if (typeof window !== 'undefined' && window.electronAPI?.fetchGoogleCalendarIcs) {
    return window.electronAPI.fetchGoogleCalendarIcs(normalized)
  }

  const response = await fetch(normalized, { headers: { Accept: 'text/calendar' } })
  if (!response.ok) throw new Error(`O Google Calendar respondeu com HTTP ${response.status}.`)
  const text = await response.text()
  if (new TextEncoder().encode(text).length > 5 * 1024 * 1024) {
    throw new Error('O calendário excede o limite de 5 MB.')
  }
  return text
}

function loadPreviousEvents() {
  try {
    const events = JSON.parse(localStorage.getItem('gcal-events') || '[]')
    return Array.isArray(events) ? events : []
  } catch {
    return []
  }
}

export async function syncAllCalendars(urls) {
  if (!Array.isArray(urls)) throw new Error('A configuração dos calendários é inválida.')

  const previousEvents = loadPreviousEvents()
  const importedEvents = []
  const errors = []

  for (const calendar of urls) {
    const label = String(calendar?.label || 'Google Calendar').trim() || 'Google Calendar'
    try {
      const text = await fetchICSUrl(calendar?.url)
      const parsed = parseICS(text)
      parsed.forEach(event => importedEvents.push({
        ...event,
        subtitle: label,
        notes: [event.description, event.location].filter(Boolean).join(' · '),
        type: 'google',
        source: 'google',
      }))
    } catch (error) {
      errors.push({
        label,
        message: error instanceof Error ? error.message : 'Não foi possível sincronizar este calendário.',
      })
    }
  }

  const failedLabels = new Set(errors.map(error => error.label))
  const events = [
    ...previousEvents.filter(event => failedLabels.has(event.subtitle)),
    ...importedEvents,
  ]
  localStorage.setItem('gcal-events', JSON.stringify(events))
  return { events, errors }
}
