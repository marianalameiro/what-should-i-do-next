import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeGoogleCalendarUrl, parseICS, syncAllCalendars } from './gcalSync.js'

test('normalizes Google secret iCal URLs and rejects other hosts', () => {
  const url = 'webcal://calendar.google.com/calendar/ical/example%40gmail.com/private-key/basic.ics'
  assert.equal(
    normalizeGoogleCalendarUrl(url),
    'https://calendar.google.com/calendar/ical/example%40gmail.com/private-key/basic.ics',
  )
  assert.throws(
    () => normalizeGoogleCalendarUrl('https://example.com/calendar.ics'),
    /Google Calendar/,
  )
})

test('parses all-day events and expands recurring events in the requested date range', () => {
  const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:all-day-event
DTSTART;VALUE=DATE:20250107
DTEND;VALUE=DATE:20250108
SUMMARY:Dia de estudo
END:VEVENT
BEGIN:VEVENT
UID:weekly-event
DTSTART:20250106T090000
DTEND:20250106T100000
RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=MO
SUMMARY:Aula recorrente
END:VEVENT
END:VCALENDAR`

  const events = parseICS(ics, { from: '2025-01-01', to: '2025-01-20' })
  assert.deepEqual(events.map(event => [event.title, event.date, event.startTime]), [
    ['Dia de estudo', '2025-01-07', null],
    ['Aula recorrente', '2025-01-06', '09:00'],
    ['Aula recorrente', '2025-01-13', '09:00'],
    ['Aula recorrente', '2025-01-20', '09:00'],
  ])
})

test('rejects malformed iCalendar content instead of returning an empty event list', () => {
  assert.throws(() => parseICS('not an iCalendar feed'), /iCal válido/)
})

test('preserves cached events and reports a failed calendar sync', async () => {
  const previousWindow = globalThis.window
  const previousStorage = globalThis.localStorage
  const store = new Map([['gcal-events', JSON.stringify([
    { id: 'existing-event', subtitle: 'Faculdade' },
  ])]])
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
  }
  globalThis.window = {
    electronAPI: {
      fetchGoogleCalendarIcs: async () => { throw new Error('offline') },
    },
  }

  try {
    const result = await syncAllCalendars([{
      url: 'https://calendar.google.com/calendar/ical/example%40gmail.com/private-key/basic.ics',
      label: 'Faculdade',
    }])
    assert.deepEqual(result.events, [{ id: 'existing-event', subtitle: 'Faculdade' }])
    assert.deepEqual(result.errors, [{ label: 'Faculdade', message: 'offline' }])
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previousStorage
  }
})
