import { describe, expect, it } from 'vitest'
import { targetsOf } from '../grid/paste/targets.ts'
import { importTargets } from './targets.ts'
import { COLUMNS, ENTRY } from './test-import.ts'

describe('where the columns of a file may go', () => {
  it('takes what only a file fills in, which nothing else may write (decision 0034 §5)', () => {
    const result = {
      ...{ path: 'north.result', type: 'choice', list: 'kinds' },
      ...{ label: { tr: 'Sonuç', en: 'Result' }, name: { tr: 'Sonuç', en: 'Result' } },
      later: 'uploads' as const,
      load: { field: 'sides.result', item: 'north' },
    }
    const closed = { ...result, path: 'south.result', load: undefined }
    const columns = [...COLUMNS, result, closed]
    const table = { recordType: 'tree', columns, others: [], lists: {} }
    const found = importTargets(table, ENTRY)
    expect(found.find(({ path }) => path === 'north.result')).toMatchObject({
      ...{ canWrite: true, only: null, spot: { field: 'sides.result', item: 'north' } },
      rule: { type: 'choice', required: false },
    })
    expect(found.find(({ path }) => path === 'south.result')).toMatchObject({
      ...{ canWrite: false, spot: null },
    })
    const pasted = targetsOf({ columns: columns, lists: {} })
    expect(pasted.find(({ path }) => path === 'north.result')?.canWrite).toBe(false)
  })
})
