// What keeps a column, in the names of the project (decision 0031, "6b-2'nin tarifi", Adım 6).
import { composeProject, type JsonObject } from '@qualitek/definition'
import { compileAccess, planArchiveColumn, type RemovalPlace } from '@qualitek/engine'
import { describe, expect, it, vi } from 'vitest'
import { loadCatalog } from '../../packages/catalog.ts'
import { captureLogger } from '../../test-support/fakes.ts'
import { createRemoval, keptBy, loggedPlaces, type RemovalAsked } from './removal.ts'

vi.mock(import('@qualitek/engine'), async (original) => {
  const engine = await original()
  return { ...engine, planArchiveColumn: vi.fn(engine.planArchiveColumn) }
})

const label = (name: string): { tr: string; en: string } => ({ tr: name, en: name })
const DEFINITION: JsonObject = {
  record_types: {
    lift: {
      label: label('Lift'),
      fields: { load: { type: 'number', label: label('Load') } },
      archived_fields: { rate: { field: { type: 'computed', label: label('Rate') } } },
    },
  },
  rules: [{ id: 'heavy', label: label('Heavy lifts') }],
  views: {
    lift_form: { label: label('New lift'), sections: [{ id: 'a' }, { label: label('Notes') }] },
  },
  imports: { sheet: { label: label('Lift sheet') } },
}
const en = (places: readonly RemovalPlace[]): unknown =>
  keptBy(DEFINITION, places).map(({ kind, labels, part }) => [
    kind,
    labels.map((one) => one['en']).join(' > '),
    ...(part === undefined ? [] : [part]),
  ])

describe('what keeps a column', () => {
  it('goes by the names on the way to it', () => {
    expect(
      en([
        { kind: 'rule', where: 'record_types.lift.fields.load.formula' },
        { kind: 'rule', where: 'record_types.lift.measures.height' },
        { kind: 'rule', where: 'rules.heavy.do[0].set' },
        { kind: 'screen', where: 'record_types.lift.describe' },
        { kind: 'screen', where: 'views.lift_form.sections[1]', part: 'section' },
        { kind: 'screen', where: "imports.sheet.columns['Net. load']" },
        { kind: 'screen', where: 'nothing.that.is.there' },
      ]),
    ).toEqual([
      ['rule', 'Lift > Load'],
      // a rule without a name is not called what the records are
      ['rule', ''],
      ['rule', 'Heavy lifts'],
      ['screen', 'Lift'],
      ['screen', 'New lift > Notes', 'section'],
      ['screen', 'Lift sheet'],
      ['screen', ''],
    ])
  })

  it('of a column that was taken away itself is the name of that', () => {
    for (const end of ['', '.formula', '.field', '.field.formula'])
      expect(
        en([
          { kind: 'rule', where: `record_types.lift.archived_fields.rate${end}`, part: 'archived' },
        ]),
        end,
      ).toEqual([['rule', 'Lift > Rate', 'archived']])
  })

  it('is said once, however often the column is in it; another part of it is another thing', () => {
    expect(
      en([
        { kind: 'rule', where: 'rules.heavy.on' },
        { kind: 'rule', where: 'rules.heavy.do[0].set' },
        { kind: 'screen', where: 'views.lift_form.where' },
        { kind: 'screen', where: 'views.lift_form.new_row', part: 'new_row' },
      ]),
    ).toEqual([
      ['rule', 'Heavy lifts'],
      ['screen', 'New lift'],
      ['screen', 'New lift', 'new_row'],
    ])
  })

  it('stands in the log without the heading of a sheet, which is a name', () => {
    const where = ["imports.sheet.columns['Net. load']", 'views.lift_form.sections[1]']
    expect(loggedPlaces(where.map((one) => ({ kind: 'screen', where: one })))).toEqual([
      ...['imports.sheet.columns', 'views.lift_form.sections[1]'],
    ])
  })
})

describe('whether it can be taken away', () => {
  const ids = ['core', 'welding', 'piping']
  const { byId } = loadCatalog()
  const definition = composeProject(
    { project: { name: 'Any', languages: ['tr', 'en'], parties: [] }, packages: ids },
    ids.flatMap((id) => byId.get(id)?.source ?? []),
  )
  const asked = (field: string, versionId = 'v1'): RemovalAsked => ({
    ...{ projectId: 'p', versionId, recordType: 'weld', view: 'weld_log_grid', field },
    ...{ definition, compiled: compileAccess(definition) },
  })

  it('is worked out once for a column of a version', () => {
    const log = captureLogger()
    const removalOf = createRemoval(log.logger)
    const plan = vi.mocked(planArchiveColumn)
    plan.mockClear()
    expect(removalOf(asked('noi_no'))).toEqual({ isAllowed: true, places: [] })
    const kept = removalOf(asked('weld_no'))
    expect(kept.isAllowed).toBe(false)
    expect(kept.places.map(({ kind }) => kind)).toContain('identity')
    expect(removalOf(asked('weld_no'))).toBe(kept)
    removalOf(asked('noi_no'))
    expect(plan).toHaveBeenCalledTimes(2)
    removalOf(asked('noi_no', 'v2'))
    expect(plan).toHaveBeenCalledTimes(3)
    expect(log.lines).toEqual([])
  })

  it('is remembered for the records it was asked of: a field of the same id in others has its own', () => {
    const removalOf = createRemoval(captureLogger().logger)
    const area = (recordType: string, view: string): boolean =>
      removalOf({ ...asked('area'), recordType, view }).isAllowed
    expect(area('line', 'line_grid')).toBe(true)
    expect(area('isometric', 'iso_grid')).toBe(false)
    expect(area('line', 'line_grid')).toBe(true)
  })

  it('is not where the validator would refuse it for a reason nobody can help; that is for the log', () => {
    const log = captureLogger()
    const problems = [{ code: 'default_inactive', where: 'record_types.weld' }]
    vi.mocked(planArchiveColumn).mockReturnValueOnce({
      ok: false,
      code: 'column_rejected',
      problems,
    })
    expect(createRemoval(log.logger)(asked('noi_no'))).toEqual({ isAllowed: false, places: [] })
    expect(log.text()).toContain('default_inactive')
  })
})
