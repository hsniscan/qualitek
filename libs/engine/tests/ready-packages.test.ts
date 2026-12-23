// What decision 0020 asks of the packages themselves, apart from who sees what (ready-roles.test.ts): the numbers of WPS
// and PQR, isometrics without a drawing, and the files that nothing closes any more.
import { describe, expect, it } from 'vitest'
import { placeNames } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import { checkCreate, compileAccess, effectiveAccess } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { person, readRealDefinition, THEM } from './support.ts'

const definition = readRealDefinition()
const at = (...path: string[]): JsonObject =>
  path.reduce((of, key) => of[key] as JsonObject, definition)
const compiled = compileAccess(definition)
const as = (role: string): Access => effectiveAccess(compiled, person([role]))

describe('the versions', () => {
  it('are the ones of decision 0020 and of the places of the welders (0019 §2)', () => {
    const packages = Object.entries(at('project', 'packages')) as [string, JsonObject][]
    expect(Object.fromEntries(packages.map(([id, p]) => [id, p['version']]))).toEqual({
      core: '1.1.0',
      welding: '1.1.0',
      piping: '1.3.0',
    })
  })
})

describe.each([
  ['wps', 'wps_no', 'wps_grid'],
  ['pqr', 'pqr_no', 'pqr_grid'],
])('%s: a number belongs to a company (62, 63)', (type, number, grid) => {
  it('its key is the number, then the owner', () => {
    expect(at('record_types', type)['key']).toEqual([number, 'owner'])
    expect(at('record_types', type)['party_field']).toBe('owner')
  })

  it('the owner has to be written and never comes by itself', () => {
    const owner = at('record_types', type, 'fields', 'owner')
    expect(owner).toMatchObject({ type: 'party', required: true })
    expect(owner).not.toHaveProperty('default')
    // who enters the document of a subcontractor belongs to the main contractor: nothing is filled in from him
    for (const role of ['welding_engineer', 'project_manager'])
      expect(checkCreate(as(role), type, { [number]: '001' }), role).toMatchObject({
        ok: true,
        owner: null,
      })
    expect(
      checkCreate(as('welding_engineer'), type, { [number]: '001', owner: THEM }),
    ).toMatchObject({ ok: true, owner: THEM })
  })

  it('the list has the owner beside the number, and both stay when it is scrolled', () => {
    const view = at('views', grid)
    expect((view['columns'] as unknown as string[]).slice(0, 2)).toEqual([number, 'owner'])
    expect(view['frozen']).toEqual([number, 'owner'])
  })
})

describe('the four places of the welders (59, 70)', () => {
  const texts = (v: unknown): readonly string[] => v as readonly string[]
  const headings = [
    ['Kök', '1. kaynakçı', 'Root', 'Welder 1'],
    ['Kök', '2. kaynakçı', 'Root', 'Welder 2'],
    ['Kapak', '1. kaynakçı', 'Cap', 'Welder 1'],
    ['Kapak', '2. kaynakçı', 'Cap', 'Welder 2'],
  ]
  const field = at('record_types', 'weld', 'fields', 'welders')

  it('are named in two lines, and in one where there is one', () => {
    const names = placeNames(field)
    expect(
      names.map(({ group, label }) => [group?.['tr'], label['tr'], group?.['en'], label['en']]),
    ).toEqual(headings)
    expect(names.map(({ full }) => full['tr'])).toEqual([
      'Kök, 1. kaynakçı',
      'Kök, 2. kaynakçı',
      'Kapak, 1. kaynakçı',
      'Kapak, 2. kaynakçı',
    ])
  })

  it('stand in the weld log as four columns side by side, each the stamp of a welder', () => {
    const columns = texts(at('views', 'weld_log_grid')['columns'])
    const first = columns.indexOf('welders[0].welder_no')
    expect(columns.slice(first, first + 4)).toEqual(
      [0, 1, 2, 3].map((i) => `welders[${String(i)}].welder_no`),
    )
    expect(columns).not.toContain('welders')
  })

  it('are all written by both files of a subcontractor', () => {
    for (const id of ['subcon_weld_update', 'weld_inspection_import']) {
      const columns = at('imports', id, 'columns')
      const places = [1, 2, 3, 4].map((n) => columns[`WELDER ${String(n)}`])
      expect(places, id).toEqual([0, 1, 2, 3].map((i) => `welders[${String(i)}]`))
    }
  })

  it('are asked in the form as one field', () => {
    const sections = at('views', 'weld_form')['sections'] as unknown as readonly JsonObject[]
    const inputs = sections.flatMap(({ fields }) => texts(fields))
    expect(inputs.filter((path) => path.startsWith('welders'))).toEqual(['welders'])
  })
})

describe('the percentage of an NDT method (83, 90)', () => {
  it('is called the NDT rate, and its help says what ten percent means', () => {
    const field = at('record_types', 'weld', 'field_groups', 'ndt', 'fields', 'requirement_percent')
    expect(field['label']).toEqual({ tr: 'NDT oranı', en: 'NDT rate' })
    expect(field['help']).toEqual({
      tr: "Bu kaynağın ait olduğu gruptan yüzde kaçına muayene yapılacağı. %10, gruptaki 100 kaynağın 10'una demektir.",
      en: "The share of the welds in this weld's group that are examined. 10% means 10 of the 100 welds in the group.",
    })
  })
})

describe('an isometric without its drawing (67)', () => {
  it('can be entered, and is found by a saved filter', () => {
    expect(at('record_types', 'isometric', 'fields', 'drawing')).not.toHaveProperty('required')
    expect(at('views', 'iso_grid')['saved_filters']).toEqual([
      {
        label: { tr: 'Çizimi eksik', en: 'Drawing missing' },
        where: { field: 'drawing', is: null },
      },
    ])
  })

  it('has nothing to be read out of', () => {
    const rules = definition['rules'] as readonly JsonObject[]
    expect(rules.find(({ id }) => id === 'check_drawing_present')).toMatchObject({
      on: ['step:extract:submit'],
      record_type: 'isometric',
      check: { field: 'drawing', is_not: null },
      else: 'block',
    })
  })

  it('is given to its two subcontractors in the list and in the form', () => {
    const companies = ['fabrication_company', 'erection_company']
    const form = at('views', 'iso_upload_form')['sections'] as unknown as readonly JsonObject[]
    const inForm = form.flatMap(({ fields }) => fields as unknown as string[])
    for (const field of companies) {
      expect(at('views', 'iso_grid')['columns']).toContain(field)
      expect(inForm).toContain(field)
    }
  })
})

describe('fields that open only when every record is the company’s own', () => {
  it('are those of a spool; no file is closed (61, 65, 66)', () => {
    const whole = Object.entries(at('record_types')).flatMap(([type, rt]) => {
      const access = (rt as JsonObject)['party_access'] as JsonObject | undefined
      const via = (access?.['via'] ?? []) as readonly JsonObject[]
      return via.some((way) => 'whole' in way) ? [type] : []
    })
    expect(whole).toEqual(['spool'])
  })
})
