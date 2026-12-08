const test = require('node:test')
const assert = require('node:assert/strict')
const { APP_MARKER, reconcileEvents } = require('./googleCalendarReconcile.cjs')

function remoteEvent(blockKey, overrides = {}) {
  return {
    id: 'google-event-1',
    summary: 'Google title',
    description: 'Google notes',
    start: { dateTime: '2025-01-07T10:00:00' },
    end: { dateTime: '2025-01-07T11:00:00' },
    extendedProperties: { private: { wsidnManagedBy: APP_MARKER, wsidnBlockKey: blockKey } },
    ...overrides,
  }
}

test('Google wins when both sides changed since the last sync', async () => {
  const blockKey = '2025-01-07::study-1'
  const state = {
    [blockKey]: {
      eventId: 'google-event-1',
      snapshot: {
        title: 'Original',
        description: '',
        date: '2025-01-07',
        startTime: '09:00',
        endTime: '10:00',
      },
    },
  }
  const result = await reconcileEvents({
    calendarId: 'dedicated',
    localBlocks: [{
      blockKey,
      date: '2025-01-07',
      block: { id: 'study-1', title: 'Local edit', startTime: '09:00', endTime: '10:00' },
    }],
    knownDates: new Set(['2025-01-07']),
    syncState: state,
    remoteEvents: [remoteEvent(blockKey)],
    timeZone: 'Europe/Lisbon',
    api: {
      insertEvent: async () => { throw new Error('unexpected insert') },
      updateEvent: async () => { throw new Error('unexpected update') },
      deleteEvent: async () => { throw new Error('unexpected delete') },
    },
  })

  assert.deepEqual(result.pulls, [{
    blockKey,
    snapshot: {
      title: 'Google title',
      description: 'Google notes',
      date: '2025-01-07',
      startTime: '10:00',
      endTime: '11:00',
    },
  }])
  assert.deepEqual(result.errors, [])
})

test('mirrors local deletions only to app-managed events', async () => {
  const blockKey = '2025-01-07::study-1'
  const deleted = []
  const result = await reconcileEvents({
    calendarId: 'dedicated',
    localBlocks: [],
    knownDates: new Set(['2025-01-07']),
    syncState: {},
    remoteEvents: [
      remoteEvent(blockKey),
      { id: 'personal-event', summary: 'Personal', start: { dateTime: '2025-01-07T12:00:00' } },
    ],
    timeZone: 'Europe/Lisbon',
    api: {
      insertEvent: async () => { throw new Error('unexpected insert') },
      updateEvent: async () => { throw new Error('unexpected update') },
      deleteEvent: async (_calendarId, eventId) => deleted.push(eventId),
    },
  })

  assert.deepEqual(deleted, ['google-event-1'])
  assert.deepEqual(result.imports, [])
})

test('imports app-managed events created on another device', async () => {
  const blockKey = '2025-01-07::study-1'
  const result = await reconcileEvents({
    calendarId: 'dedicated',
    localBlocks: [],
    knownDates: new Set(),
    syncState: {},
    remoteEvents: [remoteEvent(blockKey)],
    timeZone: 'Europe/Lisbon',
    api: {},
  })

  assert.deepEqual(result.imports, [{
    blockKey,
    id: 'study-1',
    date: '2025-01-07',
    title: 'Google title',
    description: 'Google notes',
    startTime: '10:00',
    endTime: '11:00',
  }])
})

test('removes a local block when its managed Google event was deleted', async () => {
  const blockKey = '2025-01-07::study-1'
  const result = await reconcileEvents({
    calendarId: 'dedicated',
    localBlocks: [{
      blockKey,
      date: '2025-01-07',
      block: { id: 'study-1', title: 'Local title', startTime: '09:00', endTime: '10:00' },
    }],
    knownDates: new Set(['2025-01-07']),
    syncState: { [blockKey]: { eventId: 'google-event-1', snapshot: {} } },
    remoteEvents: [],
    timeZone: 'Europe/Lisbon',
    api: {},
  })

  assert.deepEqual(result.deletedBlockKeys, [blockKey])
})

test('updates the same managed event when a block is moved locally to another date', async () => {
  const previousKey = '2025-01-07::study-1'
  const nextKey = '2025-01-08::study-1'
  const previousSnapshot = {
    title: 'Original',
    description: '',
    date: '2025-01-07',
    startTime: '09:00',
    endTime: '10:00',
  }
  const updates = []
  const result = await reconcileEvents({
    calendarId: 'dedicated',
    localBlocks: [{
      blockKey: nextKey,
      date: '2025-01-08',
      block: { id: 'study-1', title: 'Original', startTime: '09:00', endTime: '10:00' },
    }],
    knownDates: new Set(['2025-01-07', '2025-01-08']),
    syncState: { [previousKey]: { eventId: 'google-event-1', snapshot: previousSnapshot } },
    remoteEvents: [remoteEvent(previousKey, {
      summary: 'Original',
      description: '',
      start: { dateTime: '2025-01-07T09:00:00' },
      end: { dateTime: '2025-01-07T10:00:00' },
    })],
    timeZone: 'Europe/Lisbon',
    api: {
      insertEvent: async () => { throw new Error('unexpected insert') },
      updateEvent: async (_calendarId, eventId, body) => updates.push({ eventId, body }),
      deleteEvent: async () => { throw new Error('unexpected delete') },
    },
  })

  assert.equal(updates.length, 1)
  assert.equal(updates[0].eventId, 'google-event-1')
  assert.equal(updates[0].body.start.dateTime, '2025-01-08T09:00:00')
  assert.equal(updates[0].body.extendedProperties.private.wsidnBlockKey, nextKey)
  assert.deepEqual(result.deletedBlockKeys, [])
  assert.deepEqual(result.pulls, [])
  assert.equal(result.state[previousKey], undefined)
  assert.equal(result.state[nextKey].eventId, 'google-event-1')
})

test('moves the local block when its managed Google event is moved to another date', async () => {
  const previousKey = '2025-01-07::study-1'
  const nextKey = '2025-01-08::study-1'
  const previousSnapshot = {
    title: 'Original',
    description: '',
    date: '2025-01-07',
    startTime: '09:00',
    endTime: '10:00',
  }
  const updates = []
  const result = await reconcileEvents({
    calendarId: 'dedicated',
    localBlocks: [{
      blockKey: previousKey,
      date: '2025-01-07',
      block: { id: 'study-1', title: 'Original', startTime: '09:00', endTime: '10:00' },
    }],
    knownDates: new Set(['2025-01-07', '2025-01-08']),
    syncState: { [previousKey]: { eventId: 'google-event-1', snapshot: previousSnapshot } },
    remoteEvents: [remoteEvent(previousKey, {
      summary: 'Google edit',
      description: '',
      start: { dateTime: '2025-01-08T10:00:00' },
      end: { dateTime: '2025-01-08T11:00:00' },
    })],
    timeZone: 'Europe/Lisbon',
    api: {
      insertEvent: async () => { throw new Error('unexpected insert') },
      updateEvent: async (_calendarId, eventId, body) => updates.push({ eventId, body }),
      deleteEvent: async () => { throw new Error('unexpected delete') },
    },
  })

  assert.deepEqual(result.pulls, [{
    blockKey: previousKey,
    newBlockKey: nextKey,
    snapshot: {
      title: 'Google edit',
      description: '',
      date: '2025-01-08',
      startTime: '10:00',
      endTime: '11:00',
    },
  }])
  assert.equal(updates[0].body.extendedProperties.private.wsidnBlockKey, nextKey)
  assert.equal(result.state[previousKey], undefined)
  assert.equal(result.state[nextKey].eventId, 'google-event-1')
})
