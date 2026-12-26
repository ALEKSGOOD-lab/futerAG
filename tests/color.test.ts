import { levelColor, fmt, restore, pickView } from '../hooks/register'
import { test, expect } from 'claude-code/testing'

test('colors by remaining', () => {
  expect([0.9, 0.4, 0.39, 0.15, 0.14, 0].map(levelColor)).toEqual(['success', 'success', 'warning', 'warning', 'error', 'error'])
  expect(fmt(182000)).toBe('182k')
})

test('restore saved 5h limit', () => {
  const now = Date.parse('2026-11-07T12:00:00Z')
  expect(restore(undefined, now)).toBe(null)
  expect(restore({ used: 13, resetsAt: '2026-11-07T14:00:00Z' }, now)?.used).toBe(13)
  expect(restore({ used: 13, resetsAt: '2026-11-07T10:00:00Z' }, now)?.used).toBe(0)
})

test('limit view picker', () => {
  expect(pickView('', 'five')).toBe('week')
  expect(pickView('', 'week')).toBe('five')
  expect(pickView('5ч', 'week')).toBe('five')
  expect(pickView('неделя', 'five')).toBe('week')
})
