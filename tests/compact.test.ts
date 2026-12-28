import { test, expect } from 'claude-code/testing'
import { PROMPT, withPrompt } from '../hooks/compact-prompt'

const TALK = [{ role: 'user', text: 'Привет', toolUses: [] }]

test('every compaction of the chat gets the prompt, a helper\'s own does not', async ($, on) => {
  const seen: (string | undefined)[] = []
  on('session.compact', (_: any, e: any) => { seen.push(e.instructions); return { messages: TALK } })
  await $.session.compact({ trigger: 'manual', messages: TALK } as any)
  await $.session.compact({ trigger: 'auto', messages: TALK, instructions: 'сохрани план' } as any)
  await $.session.compact({ trigger: 'auto', messages: TALK, agentId: 'a1' } as any)
  expect(seen[0]).toBe(PROMPT)
  expect(seen[1]!.startsWith(PROMPT)).toBe(true)
  expect(seen[1]!.endsWith('сохрани план')).toBe(true)
  expect(seen[2]).toBe(undefined)
})

test('the typed wish comes last and the prompt is never doubled', () => {
  expect(withPrompt('  ')).toBe(PROMPT)
  const once = withPrompt('только код')
  expect(withPrompt(once)).toBe(once)
})
