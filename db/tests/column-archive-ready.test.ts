// 0033_column_archive.sql against the plans of the engine themselves (decision 0031, "6b-2'nin tarifi",
// Adım 6): every column of the ready packages that can be taken away goes, and comes back, as
// planArchiveColumn and planRestoreColumn of libs/engine write it. The engine is read from its source, as
// in install-roles.test.ts: @qualitek/db does not depend on it.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyPatch } from '../../libs/definition/src/index.ts'
import type { DefinitionPatch } from '../../libs/definition/src/index.ts'
import {
  compileAccess,
  designColumns,
  planArchiveColumn,
  planRestoreColumn,
} from '../../libs/engine/src/index.ts'
import { readRealDefinition } from '../../libs/engine/tests/support.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})
afterAll(() => teardown([owner], db))

type Definition = ReturnType<typeof readRealDefinition>
/** Where a column stands, and the type of its records. */
interface Removable {
  readonly view: string
  readonly field: string
  readonly type: string
  readonly without: Definition
  readonly inverse: DefinitionPatch
}
const real = readRealDefinition()
const compiled = compileAccess(real)
const tables = [...compiled.tables.values()].filter(({ edit }) => edit === 'inline')

const removable = (view: string): readonly Removable[] =>
  (designColumns(real, view, compiled) ?? []).flatMap(({ field }) => {
    if (field === null) return []
    const plan = planArchiveColumn(real, { view, field }, compiled)
    if (!plan.ok) return []
    const { recordType: type, definition: without, inverse } = plan
    return [{ view, field, type, without, inverse }]
  })

const asked = async (name: string, before: unknown, after: unknown): Promise<unknown> => {
  const { rows } = await owner.query(`select * from ${name}($1, $2)`, [
    JSON.stringify(before),
    JSON.stringify(after),
  ])
  return rows
}
/** As the activation compares the result of taking back with the definition of before. */
const isSame = async (one: unknown, other: unknown): Promise<unknown> => {
  const { rows } = await owner.query<{ same: boolean }>('select $1::jsonb = $2::jsonb as same', [
    JSON.stringify(one),
    JSON.stringify(other),
  ])
  return rows[0]?.same
}
const patched = (definition: Definition, patch: DefinitionPatch): Definition => {
  const applied = applyPatch(definition, patch)
  if (!applied.ok) throw new Error(JSON.stringify(applied.errors))
  return applied.definition
}
const archived = (before: unknown, after: unknown): Promise<unknown> =>
  asked('app_table_archived_field', before, after)
const restored = (before: unknown, after: unknown): Promise<unknown> =>
  asked('app_table_restored_field', before, after)

describe('every column of the ready packages that can be taken away', () => {
  let count = 0
  it.each(tables.map(({ id }) => id))(
    '%s',
    async (view) => {
      for (const { field, type, without, inverse } of removable(view)) {
        const found = [{ type, field }]
        expect(await archived(real, without), field).toEqual(found)
        const plan = planRestoreColumn(without, { view, field })
        if (!plan.ok) throw new Error(`${field}: ${JSON.stringify(plan)}`)
        expect(await restored(without, plan.definition), field).toEqual(found)
        // What takes a step back leads to the definition it began at: then the step itself is asked.
        expect(await isSame(patched(without, inverse), real), field).toBe(true)
        expect(await isSame(patched(plan.definition, plan.inverse), without), field).toBe(true)
        // one is never the other, nor an added column, nor another name
        expect(await archived(without, plan.definition), field).toEqual([])
        expect(await restored(real, without), field).toEqual([])
        for (const other of ['app_table_added_field', 'app_table_renamed_field']) {
          expect(await asked(other, real, without), field).toEqual([])
          expect(await asked(other, without, plan.definition), field).toEqual([])
        }
        count += 1
      }
    },
    180_000,
  )

  it('are 72', () => {
    expect(count).toBe(72)
  })

  it('one under another name, where its own is in use by now', async () => {
    const [first] = removable('weld_log_grid')
    if (first === undefined) throw new Error('no column')
    const { view, field, type, without } = first
    const plan = planRestoreColumn(without, { view, field, label: 'Uydurma ad' })
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    expect(await restored(without, plan.definition)).toEqual([{ type, field }])
  }, 180_000)

  it('all of one table, one after the other, and back in another order', async () => {
    const view = 'welder_grid'
    const fields = removable(view).map(({ field }) => field)
    let now = real
    for (const field of fields) {
      const plan = planArchiveColumn(now, { view, field })
      if (!plan.ok) throw new Error(`${field}: ${JSON.stringify(plan)}`)
      expect(await archived(now, plan.definition), field).toEqual([{ type: 'welder', field }])
      now = plan.definition
    }
    for (const field of [...fields.slice(2), ...fields.slice(0, 2)]) {
      const plan = planRestoreColumn(now, { view, field })
      if (!plan.ok) throw new Error(`${field}: ${JSON.stringify(plan)}`)
      expect(await restored(now, plan.definition), field).toEqual([{ type: 'welder', field }])
      now = plan.definition
    }
    expect(
      Object.keys((now['record_types'] as Record<string, object>)['welder'] ?? {}),
    ).not.toContain('archived_fields')
  }, 180_000)
})
