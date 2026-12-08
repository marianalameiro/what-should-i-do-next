import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendTasksByTime } from './recommendTasksByTime.js'

test('prefers tasks that fit the available time, then keeps tasks without estimates', () => {
  const short = { id: 'short', mins: 15 }
  const unknown = { id: 'unknown' }
  const long = { id: 'long', mins: 60 }

  assert.deepEqual(recommendTasksByTime([long, unknown, short], 30), [short, unknown])
})

test('returns longer tasks when no task can fit, rather than hiding all tasks', () => {
  const tasks = [{ id: 'long-a', mins: 60 }, { id: 'long-b', mins: 90 }]
  assert.deepEqual(recommendTasksByTime(tasks, 30), tasks)
})
