// Several columns at once (decision 0036 §4): which of them comes back from the archive, what is refused, and that one
// that is kept does not keep the others. Whole requests are in apps/api/src/projects/tables/many.db.test.ts.
import type { JsonObject } from '@qualitek/definition'
import { expect, it } from 'vitest'
import {
  MAX_COLUMNS,
  OUTSIDE_GROUPS,
  parseNewColumns,
  planAddColumns,
  planArchiveColumns,
} from '../../src/index.ts'
import type { WithoutPlace } from '../../src/index.ts'
import { COLUMN, FIELD, gone, idsOf, JOINTS, OTHER_FIELD, OWNER, added } from './support.ts'

const plan = (
  definition: JsonObject,
  columns: readonly WithoutPlace[],
  lastGone: readonly string[] = [],
): ReturnType<typeof planAddColumns> =>
  planAddColumns(
    definition,
    { view: 'joints', columns, open: [], lastGone },
    columns.map((_, i) => idsOf(`field_${String(i).padStart(12, '0')}`)),
    OWNER,
  )
const codes = async (...asked: Parameters<typeof plan>): Promise<unknown> => {
  const made = await plan(...asked)
  if (made.ok) return made.steps.map(({ field, isRestored }) => (isRestored ? field : 'new'))
  return made.code === 'columns_refused'
    ? made.columns.map(({ at, code }) => [at, code])
    : made.code
}
const number = (label: string, more: object = {}): WithoutPlace => ({
  type: 'number',
  label,
  ...more,
})
const choice = (...options: string[]): WithoutPlace => ({ type: 'choice', label: 'Paint', options })

it('a column comes back only when its unit and its decimals are the same too', async () => {
  const was = { ...COLUMN, type: 'number', unit: 'mm', decimals: 1 } as const
  const archive = gone(added(JOINTS, was).definition, FIELD)
  expect(await codes(archive, [number('PAINT', { unit: 'mm', decimals: 1 })])).toEqual([FIELD])
  for (const other of [
    number('Paint', { unit: 'in', decimals: 1 }),
    number('Paint', { unit: 'mm', decimals: 2 }),
    number('Paint', { unit: 'mm' }),
    { type: 'text', label: 'Paint' } as const,
  ])
    expect(await codes(archive, [other])).toEqual([[0, 'column_kind_differs']])
  expect(await codes(archive, [number('Paint 2', { unit: 'in' })])).toEqual(['new'])
})

it('one with options of its own comes back when it has all that are asked for', async () => {
  const was = { ...choice('OK', 'Repair', 'Cut'), after: 'zone' } as typeof COLUMN
  const archive = gone(added(JOINTS, was).definition, FIELD)
  expect(await codes(archive, [choice('repair', 'OK')])).toEqual([FIELD])
  expect(await codes(archive, [choice('OK', 'Burnt')])).toEqual([[0, 'column_kind_differs']])
})

it('of two that fit the one that went last comes back', async () => {
  const one = gone(added(JOINTS, {}).definition, FIELD)
  const two = gone(added(one, { field: OTHER_FIELD }).definition, OTHER_FIELD)
  const asked = [{ type: 'text', label: 'Paint' } as const]
  expect(await codes(two, asked, [OTHER_FIELD, FIELD])).toEqual([OTHER_FIELD])
  expect(await codes(two, asked, [FIELD, OTHER_FIELD])).toEqual([FIELD])
})

it('a table takes no more than it has room for', async () => {
  const many = Array.from({ length: MAX_COLUMNS }, (_, i) => number(`N${String(i)}`))
  expect(await codes(JOINTS, many)).toBe('table_full')
})

it('the body is a list of one to thirty columns, which name no place', () => {
  const one = { type: 'text', label: ' Paint ' }
  expect(parseNewColumns([one])).toEqual({ ok: true, columns: [{ type: 'text', label: 'Paint' }] })
  for (const wrong of [null, [], Array.from({ length: 31 }, () => one)])
    expect(parseNewColumns(wrong)).toMatchObject({ ok: false, code: 'validation_failed' })
  expect(parseNewColumns([one, { ...one, after: 'zone' }])).toMatchObject({
    code: 'columns_refused',
    columns: [{ at: 1, code: 'validation_failed' }],
  })
})

it('each that goes is a version of its own, and what the project needs stays', async () => {
  const both = added(added(JOINTS, {}).definition, {
    ...{ label: 'Other', field: OTHER_FIELD },
  }).definition
  const made = await planArchiveColumns(both, {
    ...{ view: 'joints', fields: [FIELD, 'no_such', OTHER_FIELD] },
  })
  if (!made.ok) throw new Error(made.code)
  expect(made.steps.map(({ field }) => field)).toEqual([FIELD, OTHER_FIELD])
  expect(made.kept).toEqual([{ field: 'no_such', places: [] }])
})

it('one of the ready tables stays without being looked at, and others are answered between the parts', async () => {
  const both = added(added(JOINTS, {}).definition, {
    ...{ label: 'Other', field: OTHER_FIELD },
  }).definition
  const pausesOf = async (...fields: string[]): Promise<number> => {
    let pauses = 0
    const pause = (): Promise<void> => {
      pauses += 1
      return Promise.resolve()
    }
    const made = await planArchiveColumns(both, { view: 'joints', fields }, { pause })
    if (!made.ok) throw new Error(made.code)
    expect(made.kept).toEqual(fields.includes('zone') ? [{ field: 'zone', places: [] }] : [])
    return pauses
  }
  expect(await pausesOf('zone')).toBe(0)
  const one = await pausesOf(FIELD)
  expect(one).toBeGreaterThan(3)
  expect(await pausesOf(FIELD, OTHER_FIELD, 'zone')).toBeGreaterThan(one + 2)
})

it('the groups outside are the kinds of company of the schema without the house, in its order', () => {
  expect(OUTSIDE_GROUPS).toEqual(['subcontractor', 'client', 'third_party'])
})
