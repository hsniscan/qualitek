// The list of the columns that were taken away (decision 0031, "6b-2'nin tarifi", Adım 6): what each is, and whether another
// column goes by its name by now. The last is worked out without the validator, so it is compared with what bringing the
// column back says.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import {
  archivedColumns,
  archivedCount,
  columnLabel,
  compileAccess,
  planRenameColumn,
  planRestoreColumn,
} from '../../src/index.ts'
import { readRealDefinition } from '../support.ts'
import { added, FIELD, gone, JOINTS, returned } from './support.ts'

const LOG = 'weld_log_grid'
const named = (definition: JsonObject, view: string, field: string, label: string): JsonObject => {
  const plan = planRenameColumn(definition, { view, field, label })
  if (!plan.ok) throw new Error(JSON.stringify(plan))
  return plan.definition
}
const takenOf = (definition: JsonObject, view: string): Readonly<Record<string, boolean>> =>
  Object.fromEntries(
    (archivedColumns(definition, view)?.columns ?? []).map((one) => [one.field, one.isNameTaken]),
  )
/** What bringing each of them back says of its name. */
const refusedOf = (definition: JsonObject, view: string): Readonly<Record<string, boolean>> =>
  Object.fromEntries(
    Object.keys(takenOf(definition, view)).map((field) => {
      const plan = planRestoreColumn(definition, { view, field })
      if (!plan.ok) expect(plan.code).toBe('column_name_taken')
      return [field, !plan.ok]
    }),
  )

describe('the list of what was taken away', () => {
  const real = readRealDefinition()
  const away = ['noi_no', 'noi_date', 'noi_result'].reduce((d, field) => gone(d, field, LOG), real)

  it('says of each what it is, from whichever table of the records it is asked', () => {
    const list = archivedColumns(away, LOG)
    expect(list).toMatchObject({
      recordType: 'weld',
      columns: [
        { field: 'noi_no', label: { en: 'NOI no' }, type: 'text', isNameTaken: false },
        { field: 'noi_date', label: { en: 'NOI date' }, type: 'date', isNameTaken: false },
        { field: 'noi_result', label: { en: 'NOI result' }, isNameTaken: false },
      ],
    })
    expect(archivedColumns(away, 'ndt_log_grid')).toBeNull()
    expect(archivedColumns(away, 'penalty_welds_grid')).toBeNull()
    expect(archivedColumns(away, 'fitup_submit_grid')).toEqual(list)
    expect(archivedColumns(away, 'iso_grid')).toEqual({ recordType: 'isometric', columns: [] })
    const compiled = compileAccess(away)
    const counts = [LOG, 'iso_grid', 'ndt_log_grid', 'nothing'].map((view) =>
      archivedCount(away, view, compiled),
    )
    expect(counts).toEqual([3, 0, 0, 0])
  })

  it('has the unit where there is one, and none where there is none', () => {
    const plan = added(JOINTS, { type: 'number', unit: 'mm', decimals: 1 })
    const [one] = archivedColumns(gone(plan.definition, FIELD), 'joints')?.columns ?? []
    expect(one).toEqual({
      ...{ field: FIELD, type: 'number', unit: 'mm', isNameTaken: false },
      label: columnLabel(plan.definition, { type: 'joint', field: FIELD }),
    })
    expect(archivedColumns(away, LOG)?.columns[0]).not.toHaveProperty('unit')
  })

  it('the name of a column is the same in the archive and out of it, and none of what never was', () => {
    const at = { type: 'weld', field: 'noi_no' }
    expect(columnLabel(away, at)).toEqual(columnLabel(real, at))
    expect(columnLabel(real, at)).toMatchObject({ en: 'NOI no' })
    expect(columnLabel(real, { type: 'weld', field: 'constructor' })).toEqual({})
  })
})

describe('a name that is in use by now', () => {
  const real = readRealDefinition()

  it('by another column of the records', () => {
    const away = named(gone(real, 'noi_no', LOG), LOG, 'noi_date', 'NOI NO')
    expect(takenOf(away, LOG)).toEqual({ noi_no: true })
    expect(refusedOf(away, LOG)).toEqual(takenOf(away, LOG))
  })

  it('but not by one that is in the archive too, until that comes back', () => {
    const first = gone(real, 'noi_no', LOG)
    const both = gone(named(first, LOG, 'noi_date', 'NOI no'), 'noi_date', LOG)
    expect(takenOf(both, LOG)).toEqual({ noi_no: false, noi_date: false })
    expect(refusedOf(both, LOG)).toEqual(takenOf(both, LOG))
    expect(takenOf(returned(both, 'noi_date', LOG), LOG)).toEqual({ noi_no: true })
  })

  it('in a table of other records that showed it past a link', () => {
    // the joints show the zone of the plan; a plan has no table of its own that is typed into
    const table = {
      ...{ type: 'grid', module: 'papers', label: { tr: 'plans', en: 'plans' }, edit: 'inline' },
      ...{ record_type: 'plan', columns: ['plan_no', 'keeper', 'note'], filters: [] },
    }
    const views = { ...(JOINTS['views'] as JsonObject), plans: table }
    const types = JOINTS['record_types'] as Record<string, Record<string, JsonObject>>
    const plan = types['plan'] ?? {}
    const note = { type: 'text', label: { tr: 'Note', en: 'Note' } }
    const joints = views['joints' as keyof typeof views] as unknown as { columns: string[] }
    const modules = JOINTS['modules'] as Record<string, JsonObject>
    const papers = modules['papers'] ?? {}
    const menu = [...((papers['menu'] as string[] | undefined) ?? []), 'plans']
    const base = {
      ...JOINTS,
      modules: { ...modules, papers: { ...papers, menu } },
      record_types: { ...types, plan: { ...plan, fields: { ...plan['fields'], note } } },
      views: {
        ...views,
        joints: {
          ...joints,
          columns: [...joints.columns.slice(0, 4), 'plan.note', ...joints.columns.slice(4)],
        },
      },
    } as unknown as JsonObject
    const away = gone(base, 'note', 'plans')
    expect(takenOf(away, 'plans')).toEqual({ note: false })
    const later = added(away, { label: 'Note', after: 'zone' }).definition
    expect(takenOf(later, 'plans')).toEqual({ note: true })
    expect(refusedOf(later, 'plans')).toEqual(takenOf(later, 'plans'))
  })
})
