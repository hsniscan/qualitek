// What the log is told of a record a hidden field keeps back (decision 0019 §1, closed_to_you): the path
// of the field, once, and nothing else of the record or of the person.
import type { RowRefused } from '@qualitek/engine'
import { expect, it } from 'vitest'
import { captureLogger } from '../test-support/fakes.ts'
import { logUnseen } from './write-routes.ts'

const refused = (...paths: readonly string[]): RowRefused =>
  ({
    ...{ id: 'the id', code: 'validation_failed', takenBy: null },
    fields: [{ path: 'told', code: 'required' }],
    forLog: () => paths.map((path) => ({ path, item: 'the item' })),
  }) as unknown as RowRefused

it('says which fields, each once', () => {
  const { logger, lines } = captureLogger()
  const at = { projectId: 'p', type: 't' }
  logUnseen(logger, at, [refused('a', 'b.c'), refused(), refused('a')])
  const { time, level, message, ...told } = JSON.parse(lines[0] ?? '') as Record<string, unknown>
  expect([typeof time, level, typeof message]).toEqual(['string', 'info', 'string'])
  expect(told).toEqual({ ...at, paths: ['a', 'b.c'] })
  logUnseen(logger, at, [refused()])
  expect(lines).toHaveLength(1)
})
