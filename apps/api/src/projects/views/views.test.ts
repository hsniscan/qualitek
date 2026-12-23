// The address of a table (decision 0021 §4): what cannot be the id of a view never reaches the project.
import { describe, expect, it } from 'vitest'
import { viewParams } from './routes.ts'

const read = (viewId?: string): unknown =>
  viewParams({ path: viewId === undefined ? {} : { viewId }, query: {} })

describe('the id in the address', () => {
  it.each(['a', 'sample_table', 'constructor', `a${'b'.repeat(63)}`])('%s is one', (viewId) => {
    expect(read(viewId)).toEqual({ ok: true, value: { viewId } })
  })

  it.each([undefined, '', 'Sample', '1a', 'a-b', 'a b', 'a\n', "a'--", `a${'b'.repeat(64)}`])(
    '%j is none',
    (viewId) => {
      const fields = [{ field: 'viewId', rule: 'invalid' }]
      expect(read(viewId)).toEqual({ ok: false, fields })
    },
  )
})
