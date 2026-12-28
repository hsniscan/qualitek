// Which columns of the ready tables can be taken away (decision 0031 §9, K23), by hand: it changes when a package comes to
// use a field somewhere, or no longer does. The others say where they are used.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import {
  accessDiff,
  compileAccess,
  designColumns,
  planArchiveColumn,
  planRestoreColumn,
} from '../../src/index.ts'
import { readRealDefinition } from '../support.ts'
import { expectSameDefinition } from './support.ts'

const REMOVABLE: Readonly<Record<string, string>> = {
  weld_log_grid: 'noi_no noi_date noi_result',
  spool_grid: '',
  line_grid: 'area weld_count progress_percent',
  fitup_submit_grid: '',
  weld_submit_grid: '',
  iso_grid: 'uploaded_by draft_count weld_count matched_count unmatched_count iso_status',
  iso_draft_grid:
    'spool_no size_inch weld_type location material thickness_mm ndt_percent previous_weld_no',
  ndt_requests_grid: 'weld_count reported_count',
  ndt_reports_grid: '',
  ndt_rules_grid: '',
  penalty_grid: 'override_reason',
  tp_grid: 'fluid_code piping_class ped_category',
  tp_documents_grid: 'generated_file signed',
  punch_grid: 'subsystem',
  ncr_grid: 'area location_text',
  welder_grid: 'company_no nationality weld_count rt_tested reject_rate first_rt_status',
  wps_grid:
    'revision base_material filler thickness_min_mm thickness_max_mm dia_min_inch dia_max_inch pwht approval_date file',
  pqr_grid:
    'process material_group thickness_tested_mm thickness_min_mm thickness_max_mm dia_tested_inch certificate',
  consumable_grid: 'brand filler_type certificate_no certificate',
  machine_grid: 'machine_type serial_no calibration_date certificate',
  wpqt_grid: 'planned_date wpqt_status',
  qualification_grid: '',
  tester_grid: 'organisation accreditation_no',
  task_grid: 'department priority evidence',
  staff_grid: 'department email active',
}
const real = readRealDefinition()
const compiled = compileAccess(real)
const tables = [...compiled.tables.values()].filter(({ edit }) => edit === 'inline')
const plan = (view: string, field: string): ReturnType<typeof planArchiveColumn> =>
  planArchiveColumn(real, { view, field }, compiled)

describe('the columns of the ready tables that can be taken away', () => {
  it('are 72, in 25 tables', () => {
    expect(tables.map(({ id }) => id).toSorted()).toEqual(Object.keys(REMOVABLE).toSorted())
    const all = Object.values(REMOVABLE).flatMap((names) => names.split(' ').filter(Boolean))
    expect(all).toHaveLength(72)
  })

  it.each(tables.map(({ id }) => id))(
    '%s',
    (view) => {
      const columns = designColumns(real, view, compiled) ?? []
      const without: (readonly [string, JsonObject])[] = columns.flatMap(({ field }) => {
        if (field === null) return []
        const one = plan(view, field)
        if (one.ok) return [[field, one.definition] as const]
        expect(one.code, field).toBe('column_not_removable')
        const places = one.code === 'column_not_removable' ? one.places : []
        expect(places, field).not.toEqual([])
        // what a role may do is no use of the column, but follows from one
        expect(places.filter(({ where }) => where.startsWith('roles.'))).toEqual([])
        return []
      })
      expect(without.map(([field]) => field).join(' ')).toBe(REMOVABLE[view])
      for (const [field, definition] of without) {
        const back = planRestoreColumn(definition, { view, field })
        if (!back.ok) throw new Error(`${field}: ${JSON.stringify(back)}`)
        expectSameDefinition(back.definition, real, field)
        expect(accessDiff(real, back.definition), field).toEqual([])
        expect(back.effect.skipped).toBe(0)
      }
      // the largest table is validated some sixty times
    },
    180_000,
  )

  it('and two that are kept by a screen alone', () => {
    expect(plan('ndt_rules_grid', 'note')).toMatchObject({
      places: [{ kind: 'screen', where: 'views.ndt_rule_form.sections[3]', part: 'section' }],
    })
    expect(plan('iso_grid', 'area')).toMatchObject({
      places: [
        { kind: 'screen', where: 'views.weld_log_grid.new_row.carry[1].with', part: 'new_row' },
        { kind: 'screen', where: 'views.isometric_detail.header' },
      ],
    })
  })
})
