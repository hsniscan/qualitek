import { expect, it } from 'vitest'
import { inOne } from './parts.tsx'

it('leaves out the parts of a number that are empty', () => {
  expect(inOne(['F-1', '', 'T1'])).toBe('F-1 / T1')
  expect(inOne(['F-1', ''])).toBe('F-1')
})
