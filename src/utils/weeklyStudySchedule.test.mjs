import test from 'node:test'
import assert from 'node:assert/strict'
import { buildWeeklyStudySchedule } from './weeklyStudySchedule.js'

test('respects weekly subject limits and leaves the protected day without study blocks', () => {
  const subjects = [
    { key: 'math', name: 'Matemática' },
    { key: 'history', name: 'História' },
  ]
  const weekStart = new Date(2026, 11, 7)
  const { days, plannedHours } = buildWeeklyStudySchedule({
    subjects,
    firstSubjectName: 'Matemática',
    weeklyLimits: { math: 1, history: 2 },
    protectedDay: 3,
    sessionsPerDay: 2,
    weekStart,
  })

  assert.equal(days.length, 7)
  assert.equal(days[2].protected, true)
  assert.deepEqual(days[2].subjects, [])
  assert.deepEqual(plannedHours, { math: 1, history: 2 })
})

test('uses all subjects without a configured limit and handles empty subject lists', () => {
  const weekStart = new Date(2026, 11, 7)
  const { days, plannedHours } = buildWeeklyStudySchedule({
    subjects: [{ key: 'science', name: 'Ciência' }],
    sessionsPerDay: 1,
    weekStart,
  })
  assert.equal(plannedHours.science, 7)
  assert.deepEqual(buildWeeklyStudySchedule({ subjects: [], weekStart }).plannedHours, {})
  assert.equal(days.length, 7)
})
