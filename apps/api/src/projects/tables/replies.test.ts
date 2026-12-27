// The answers no real project brings about: a column that only the validator refuses, and an agreement
// with the database that is broken. The others are in design.db.test.ts.
import { describe, expect, it } from 'vitest'
import { DatabaseContractError } from '../../people/rows.ts'
import { scriptedDb } from '../../test-support/scripted-db.ts'
import type { StoredChange } from '../roles/change-sql.ts'
import { FAILURE_ANSWERS, refusalReply } from './outcomes.ts'
import { activateTable, isAppliedChange, tableOf } from './sql.ts'

describe('a refusal', () => {
  it('of the validator is 422 and does not say why: nothing the person typed is wrong', () => {
    const problems = [{ code: 'group_items_collide', where: 'record_types.x' }]
    expect(refusalReply({ code: 'column_rejected', problems })).toEqual({
      ...{ ok: false, status: 422, code: 'column_rejected' },
    })
  })

  it('that is a fault of the server is 500, and the page is not told which', () => {
    expect(FAILURE_ANSWERS.invalid_patch).toEqual({ status: 500, code: 'internal_error' })
  })

  it('has its own code, but for that one', () => {
    for (const [failure, { code }] of Object.entries(FAILURE_ANSWERS))
      if (failure !== 'invalid_patch') expect(code).toBe(failure)
  })
})

const PATCH: StoredChange = {
  ...{ id: 'p', at: new Date(0), decidedBy: 'u', status: 'applied', baseId: 'a', resultId: 'b' },
  ...{ revertsId: null, aboutTable: true, impact: null },
  told: { action: 'add_column', view: 'sample_grid', type: 'sample', field: 'field_0123456789ab' },
}

describe('what a patch says', () => {
  it('is read of a table, and of nothing else', () => {
    expect(tableOf(PATCH)).toEqual(PATCH.told)
    expect(tableOf({ ...PATCH, aboutTable: false })).toBeNull()
    expect(() => tableOf({ ...PATCH, told: { action: 'rename', role: 'x' } })).toThrow(
      DatabaseContractError,
    )
  })

  it('names a column where it is of one, and only there', () => {
    const at = { view: 'sample_grid', type: 'sample' }
    const layout = {
      ...{ ...at, action: 'arrange_columns', asked: { order: ['number'], hidden: [] } },
      counts: { moved: 1, hidden: 0, shown: 0 },
    }
    expect(tableOf({ ...PATCH, told: layout })).toEqual(layout)
    expect(tableOf({ ...PATCH, told: { ...at, action: 'revert' } })).toEqual({
      ...{ ...at, action: 'revert' },
    })
    const wrong = [
      ...['add_column', 'rename_column', 'archive_column', 'restore_column'].map((action) => ({
        ...{ ...at, action },
      })),
      { ...layout, counts: undefined },
      { ...layout, asked: { order: ['number'] } },
      { ...layout, view: undefined },
    ]
    for (const told of wrong)
      expect(() => tableOf({ ...PATCH, told }), JSON.stringify(told)).toThrow(DatabaseContractError)
  })

  it('can be taken back when it is applied on a version, and about a table', () => {
    expect(isAppliedChange(PATCH)).toBe(true)
    for (const over of [{ aboutTable: false }, { status: 'reverted' }, { baseId: null }])
      expect(isAppliedChange({ ...PATCH, ...over }), JSON.stringify(over)).toBe(false)
  })
})

describe('the function that puts a change in force', () => {
  const answered = (rows: readonly object[]): Promise<string> => {
    const { tx } = scriptedDb([{ when: /app_definition_activate_table/, rows }])
    return activateTable(tx, { tokenHash: Buffer.alloc(32), projectId: 'p' }, 'x')
  }
  it('answers in the words that are listed', async () => {
    expect(await answered([{ outcome: 'column_in_use' }])).toBe('column_in_use')
    await expect(answered([{ outcome: 'done' }])).rejects.toThrow(DatabaseContractError)
    await expect(answered([])).rejects.toThrow(DatabaseContractError)
  })
})
