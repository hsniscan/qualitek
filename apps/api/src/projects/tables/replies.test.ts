// The answers no real project brings about: a column that only the validator refuses, and an agreement
// with the database that is broken. The others are in design.db.test.ts.
import { describe, expect, it } from 'vitest'
import { DatabaseContractError } from '../../people/rows.ts'
import { scriptedDb } from '../../test-support/scripted-db.ts'
import type { StoredChange } from '../roles/change-sql.ts'
import { FAILURE_ANSWERS, refusalReply } from './outcomes.ts'
import { activateTable, fieldOf, isAppliedChange, isOf, tableOf, type StoredTable } from './sql.ts'

describe('a refusal', () => {
  it('of the validator is 422 and does not say why: nothing the person typed is wrong', () => {
    const problems = [{ code: 'group_items_collide', where: 'record_types.x' }]
    expect(refusalReply({ code: 'column_rejected', problems })).toEqual({
      ...{ ok: false, status: 422, code: 'column_rejected' },
    })
  })

  it('of a name another option has says which one, and whether it can be chosen', () => {
    const more = { at: 'added.0', isOpen: false, like: { tr: 'Eski', en: 'Old' } }
    expect(refusalReply({ code: 'option_name_taken', ...more })).toEqual({
      ...{ ok: false, status: 409, code: 'option_name_taken', details: more },
    })
    expect(refusalReply({ code: 'options_full', limit: 200 })).toEqual({
      ...{ ok: false, status: 409, code: 'options_full', details: { limit: 200 } },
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
    const options = {
      ...{ ...at, action: 'edit_options', field: 'kind' },
      asked: { names: [{ option: 'a', label: 'A' }], added: ['B'], closed: [], opened: ['c'] },
      counts: { renamed: 1, added: 1, closed: 0, opened: 1 },
    }
    expect(tableOf({ ...PATCH, told: options })).toEqual(options)
    const places = {
      ...{ ...at, action: 'edit_places', field: 'crew' },
      asked: {
        names: [
          { place: 0, label: 'A' },
          { place: 2, group: '' },
        ],
        added: [{ group: '', label: 'B', after: 'number' }],
        removesLast: false,
      },
      counts: { renamed: 2, added: 1, removed: 0 },
    }
    expect(tableOf({ ...PATCH, told: places })).toEqual(places)
    const wrong = [
      { ...places, field: undefined },
      { ...places, asked: { ...places.asked, names: [{ label: 'A' }] } },
      { ...places, asked: { ...places.asked, removesLast: undefined } },
      { ...places, counts: { ...places.counts, added: undefined } },
      { ...options, field: undefined },
      { ...options, asked: { ...options.asked, names: ['a'] } },
      { ...options, asked: { ...options.asked, closed: undefined } },
      { ...options, counts: { ...options.counts, opened: undefined } },
      ...['add_column', 'rename_column', 'archive_column', 'restore_column'].map((action) => ({
        ...{ ...at, action },
      })),
      { ...layout, counts: undefined },
      { ...layout, asked: { order: ['number'] } },
      { ...layout, view: undefined },
      { action: 'arrange_card', type: 'sample' },
      { action: 'arrange_card', asked: { tabs: [], hidden: [] } },
    ]
    for (const told of wrong)
      expect(() => tableOf({ ...PATCH, told }), JSON.stringify(told)).toThrow(DatabaseContractError)
  })

  it('is of one table or of one card, never of both, though both are of one type', () => {
    const [view, card] = [{ view: 'sample_grid' }, { card: 'sample' }]
    const ofCard = { action: 'arrange_card', type: 'sample', asked: { tabs: [], hidden: [] } }
    const told = (what: object): StoredTable =>
      tableOf({ ...PATCH, told: what }) as unknown as StoredTable
    const all = [
      told(ofCard),
      told({ action: 'revert', type: 'sample' }),
      told(PATCH.told as object),
      told({
        ...{ ...view, action: 'edit_options', type: 'sample', field: 'kind' },
        asked: { names: [], added: [], closed: ['a'], opened: [] },
        counts: { renamed: 0, added: 0, closed: 1, opened: 0 },
      }),
      told({
        ...{ ...view, action: 'edit_places', type: 'sample', field: 'crew' },
        asked: { names: [], added: [], removesLast: true },
        counts: { renamed: 0, added: 0, removed: 1 },
      }),
      told({ action: 'revert', type: 'sample', ...view }),
    ]
    expect(all.map((one) => isOf(one, card))).toEqual([true, true, false, false, false, false])
    expect(all.map((one) => isOf(one, view))).toEqual([false, false, true, true, true, true])
    for (const one of all) {
      expect(isOf(one, { card: 'other' })).toBe(false)
      expect(isOf(one, { view: 'other_grid' })).toBe(false)
    }
    expect(all.map(fieldOf)).toEqual([
      ...[undefined, undefined, 'field_0123456789ab', 'kind', 'crew', undefined],
    ])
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
    expect(await answered([{ outcome: 'option_in_use' }])).toBe('option_in_use')
    expect(await answered([{ outcome: 'place_in_use' }])).toBe('place_in_use')
    await expect(answered([{ outcome: 'done' }])).rejects.toThrow(DatabaseContractError)
    await expect(answered([])).rejects.toThrow(DatabaseContractError)
  })
})
