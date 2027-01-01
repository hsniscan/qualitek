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
  it('are the ones of decision 0020, of the places of the welders (0019 §2) of what each section is for (92) of the NDT rules (0023) of the new row and what its drawing gives it, the days of done work and who opens a drawing (0024), of a weld without a position (0032), and of the uploads (0034)', () => {
    const packages = Object.entries(at('project', 'packages')) as [string, JsonObject][]
    expect(Object.fromEntries(packages.map(([id, p]) => [id, p['version']]))).toEqual({
      core: '1.2.1',
      welding: '1.6.0',
      piping: '1.10.0',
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
    ['Root', 'Welder 1', 'Root', 'Welder 1'],
    ['Root', 'Welder 2', 'Root', 'Welder 2'],
    ['Cap', 'Welder 1', 'Cap', 'Welder 1'],
    ['Cap', 'Welder 2', 'Cap', 'Welder 2'],
  ]
  const field = at('record_types', 'weld', 'fields', 'welders')

  it('are named in two lines, and in one where there is one', () => {
    const names = placeNames(field)
    expect(
      names.map(({ group, label }) => [group?.['tr'], label['tr'], group?.['en'], label['en']]),
    ).toEqual(headings)
    expect(names.map(({ full }) => full['tr'])).toEqual([
      'Root, Welder 1',
      'Root, Welder 2',
      'Cap, Welder 1',
      'Cap, Welder 2',
    ])
  })

  it('stand in the weld log as four columns side by side, into which a welder is written', () => {
    const columns = texts(at('views', 'weld_log_grid')['columns'])
    const first = columns.indexOf('welders[0]')
    expect(columns.slice(first, first + 4)).toEqual(
      [0, 1, 2, 3].map((i) => `welders[${String(i)}]`),
    )
    expect(columns).not.toContain('welders')
    expect(at('views', 'weld_log_grid')['edit']).toBe('inline')
  })

  it('show the number of the welder, which is the key: one welder has it, and an old one is still found', () => {
    const welder = at('record_types', 'welder')
    expect(welder).toMatchObject({ key: ['welder_no'], key_history: true })
    // a candidate has the number of the test there, so there always is one
    expect((welder['fields'] as JsonObject)['welder_no']).toMatchObject({
      ...{ type: 'text', required: true },
      editable_by: ['welding_engineer', 'project_manager'],
    })
  })

  it('beside it stands the number of their own company, which two welders may share', () => {
    const fields = at('record_types', 'welder', 'fields')
    expect(fields['company_no']).toMatchObject({
      ...{ type: 'text', label: { tr: 'Firma numarası', en: 'Company no' } },
    })
    expect(fields['company_no']).not.toHaveProperty('required')
    expect(texts(at('views', 'welder_grid')['columns']).slice(0, 2)).toEqual([
      ...['welder_no', 'company_no'],
    ])
  })

  it('and the number is given by the main contractor: a subcontractor neither adds nor changes a welder', () => {
    const able = Object.keys(at('roles')).filter(
      (role) => checkCreate(as(role), 'welder', { welder_no: 'T001', name: 'x', company: THEM }).ok,
    )
    expect(able).toEqual(['project_manager', 'welding_engineer'])
    expect(as('subcon_quality').record('welder', 'update')).toBeNull()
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

describe('what each section is for (92)', () => {
  const modules = Object.values(at('modules')) as unknown as readonly JsonObject[]
  const shown = modules.flatMap(({ menu }) => menu as unknown as readonly string[])

  const textsOf = (id: string): Readonly<Record<string, string>> => {
    const written = at('views', id)['description'] as JsonObject | undefined
    return (written ?? {}) as Record<string, string>
  }

  it.each(shown)('%s says it, shortly and in both languages', (id) => {
    const description = textsOf(id)
    expect(Object.keys(description)).toEqual(['tr', 'en'])
    for (const text of Object.values(description)) {
      expect(text.length).toBeGreaterThan(40)
      expect(text).toMatch(/^[^\s].*\.$/u)
      expect(text).not.toMatch(/[—–]/u)
      expect(text.split(/[.](?:\s|$)/u).filter(Boolean).length).toBeLessThanOrEqual(3)
    }
  })

  it('there are fifty of them, and none stands twice', () => {
    expect(shown).toHaveLength(50)
    for (const lang of ['tr', 'en'])
      expect(new Set(shown.map((id) => textsOf(id)[lang])).size, lang).toBe(50)
  })
})

describe('the percentage of an NDT method (83, 90)', () => {
  it('is called the NDT rate, and its help says what ten percent means', () => {
    const field = at('record_types', 'weld', 'field_groups', 'ndt', 'fields', 'group_rate')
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
        label: { tr: 'Drawing missing', en: 'Drawing missing' },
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

describe('the number a welder gets when the test is passed (93)', () => {
  const rules = definition['rules'] as readonly JsonObject[]
  const place = (id: string): number => rules.findIndex((rule) => rule['id'] === id)

  // the rule after it writes the number into the key of the welder, which is never empty
  it('is there before the step that gives it is submitted', () => {
    expect(rules[place('check_welder_no_assigned')]).toMatchObject({
      on: ['step:site_number:submit'],
      record_type: 'wpqt_request',
      check: { field: 'assigned_welder_no', is_not: null },
      else: 'block',
    })
    expect(place('check_welder_no_assigned')).toBeLessThan(place('wpqt_assign_site_no'))
  })

  it('is written by those who write the number of a welder, and by nobody else', () => {
    const able = Object.keys(at('roles')).filter(
      (role) =>
        as(role)
          .record('wpqt_request', 'update')
          ?.permits.some(({ writable }) => writable.has('assigned_welder_no')) === true,
    )
    expect(able).toEqual(['project_manager', 'welding_engineer'])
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

describe('the position is asked of a test, not of a weld (160, K9)', () => {
  it('stands only in what the test and the qualification of a welder have', () => {
    const named = Object.entries(definition).flatMap(([part, all]) => {
      const entries: (readonly [string, unknown])[] = Array.isArray(all)
        ? (all as { readonly id: string }[]).map((one) => [one.id, one])
        : Object.entries(all as JsonObject)
      return entries.flatMap(([id, one]) =>
        /position|pozisyon/iu.test(JSON.stringify(one)) ? [`${part}.${id}`] : [],
      )
    })
    expect(named.toSorted()).toEqual([
      'imports.qualification_import',
      'option_lists.weld_positions',
      'record_types.qualification',
      'record_types.wpqt_request',
      'rules.wpqt_create_qualification',
      'views.qualification_grid',
      'views.wpqt_grid',
      'views.wpqt_request_form',
    ])
  })

  it('the check of the welder still looks at the process and the material group', () => {
    const rules = definition['rules'] as unknown as readonly JsonObject[]
    const check = rules.find(({ id }) => id === 'check_scope_process')?.['check'] as JsonObject
    const { all } = check['where'] as { readonly all: readonly JsonObject[] }
    expect(all.map(({ field }) => field)).toEqual([
      ...['welder', 'status', 'processes', 'material_groups'],
    ])
  })
})

describe('why a weld is radiographed (decision 0032)', () => {
  it('has a colour where it is a penalty or the first work of a welder, and only there', () => {
    const items = at('option_lists', 'rt_categories')['items'] as unknown as readonly JsonObject[]
    expect(items.map(({ id, color }) => [id, color])).toEqual([
      ['process', undefined],
      ['welder_production', 'blue'],
      ['penalty', 'orange'],
      ['repair', undefined],
    ])
  })
})

describe('the card of a weld (decision 0032)', () => {
  it('begins with where the weld is, and has its material before the NDT', () => {
    const sections = at('views', 'weld_detail')['sections'] as unknown as readonly JsonObject[]
    expect(sections.map(({ label, fields }) => [label, fields])).toEqual([
      [{ tr: 'Yeri', en: 'Location' }, ['iso', 'line', 'spool', 'test_package', 'area', 'company']],
      [
        { tr: 'Fabrication', en: 'Fabrication' },
        ['fitup_date', 'weld_date', 'wps', 'process', 'welders'],
      ],
      [{ tr: 'Material', en: 'Material' }, ['group:sides']],
      [{ tr: 'NDT', en: 'NDT' }, ['group:ndt']],
    ])
  })
})
