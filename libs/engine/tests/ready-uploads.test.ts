// What uploading a weld log asks of the ready packages (decision 0034 §4, §4c, §5 to §7). The lists are written by hand
// from the decision, never made by the code: when the packages change, they are changed by hand with them.
import type { JsonObject } from '@qualitek/definition'
import { describe, expect, it } from 'vitest'
import { checkCreate, compileAccess, compileRecords, effectiveAccess } from '../src/index.ts'
import type { Access } from '../src/index.ts'
import { decidedWith } from '../src/access/replace.ts'
import { person, readRealDefinition, THEM } from './support.ts'

const definition = readRealDefinition()
const at = (...path: string[]): JsonObject =>
  path.reduce((of, key) => of[key] as JsonObject, definition)
const compiled = compileAccess(definition)
const as = (role: string): Access => effectiveAccess(compiled, person([role]))
const ROLES = Object.keys(at('roles'))
const imports = at('imports') as Record<string, JsonObject>

const KEY = { 'ISO NO': 'iso', SPOOL: 'spool', 'WELD NO': 'weld_no' }
const WELDING = {
  ...{ 'WELD DATE': 'weld_date', WPS: 'wps' },
  ...{ 'WELDER 1': 'welders[0]', 'WELDER 2': 'welders[1]' },
  ...{ 'WELDER 3': 'welders[2]', 'WELDER 4': 'welders[3]' },
  ...{ 'HEAT NO 1': 'side_1.heat_no', 'HEAT NO 2': 'side_2.heat_no' },
}
const VT = { 'VT REPORT NO': 'vt_report_no', 'VT DATE': 'vt_date', 'VT RESULT': 'vt_result' }

/** The columns of every method, then those of a few. */
const ndt = (
  name: string,
  item: string,
  more: Record<string, string> = {},
): Record<string, string> =>
  Object.fromEntries(
    Object.entries({
      ...{ 'RATE (%)': 'group_rate', REQUEST: 'request', 'REPORT NO': 'report' },
      ...{ 'REPORT DATE': 'report_date', RESULT: 'result', 'DEFECT DETAIL': 'defect' },
      ...more,
    }).map(([heading, field]) => [`${name} ${heading}`, `${item}.${field}`]),
  )
const DEFECT = { 'DEFECT TYPE': 'defect_type', 'DEFECT LENGTH (MM)': 'defect_length_mm' }
const NDT: Readonly<Record<string, string>> = {
  ...ndt('MT/PT', 'mt_pt', { TECHNIQUE: 'technique' }),
  ...ndt('RT', 'rt', { ...DEFECT, 'FILM NO': 'film_no' }),
  ...ndt('UT', 'ut', DEFECT),
  ...ndt('PAUT', 'paut', DEFECT),
  ...ndt('PMI', 'pmi'),
  ...ndt('FERRITE', 'ferrite'),
  ...ndt('PWHT', 'pwht'),
  ...ndt('HT', 'ht'),
}

/** Other names a file has for the same column. */
const called = (path: string, ...names: readonly string[]): Record<string, string> =>
  Object.fromEntries(names.map((name) => [name, path]))
const ISO_NO = ['ISO NO.', 'ISOMETRIC NO', 'ISOMETRIC NO.', 'ISOMETRIC NUMBER']

describe('the headings of the weld log', () => {
  it('are those of a whole log, the results of every method among them', () => {
    expect(imports['weld_log_import']?.['columns']).toEqual({
      ...KEY,
      ...{ COMPANY: 'company', AREA: 'area', 'LINE NO': 'line', 'WELD TYPE': 'weld_type' },
      ...{ 'SHOP/FIELD': 'location', 'SIZE (IN)': 'size_inch', 'THK (MM)': 'thickness_mm' },
      ...{ 'PIPING CLASS': 'piping_class', FLUID: 'fluid_code' },
      ...{ 'MATERIAL 1': 'side_1.material_grade', 'MATERIAL 2': 'side_2.material_grade' },
      ...{ 'FIT-UP DATE': 'fitup_date', 'RT CATEGORY': 'rt_category', 'VT RATE (%)': 'vt_rate' },
      ...WELDING,
      ...VT,
      ...NDT,
    })
  })

  it('of a subcontractor are those of the welding, of the visual inspection and of the results of every method', () => {
    // the rate is the main contractor's: nobody uploads it in the place of a result
    const rates = Object.keys(NDT).filter((heading) => heading.endsWith(' RATE (%)'))
    expect(rates).toHaveLength(8)
    const results = Object.entries(NDT).filter(([heading]) => !rates.includes(heading))
    expect(imports['subcon_weld_update']?.['columns']).toEqual({
      ...{ ...KEY, ...WELDING, ...VT },
      ...Object.fromEntries(results),
    })
    const fields = at('record_types', 'weld', 'field_groups', 'ndt', 'fields')
    for (const [heading, path] of results)
      expect(fields[path.split('.')[1] ?? ''], heading).toMatchObject({ importable: true })
  })

  it('of the lists of lines, isometrics and spools are those of their own fields', () => {
    expect(imports['line_import']).toMatchObject({
      ...{ record_type: 'line', mode: 'upsert', match: ['line_no'] },
    })
    expect(imports['line_import']?.['columns']).toEqual({
      ...{ 'LINE NO': 'line_no', AREA: 'area', DESCRIPTION: 'description' },
      ...called('line_no', 'LINE', 'LINE NO.', 'LINE NUMBER'),
    })
    expect(imports['isometric_import']).toMatchObject({
      ...{ record_type: 'isometric', mode: 'upsert', match: ['iso_no'] },
    })
    expect(imports['isometric_import']?.['columns']).toEqual({
      ...{ 'ISO NO': 'iso_no', REVISION: 'revision', 'LINE NO': 'line', AREA: 'area' },
      ...{ 'FABRICATION COMPANY': 'fabrication_company', 'ERECTION COMPANY': 'erection_company' },
      ...{ FLUID: 'fluid_code', 'PIPING CLASS': 'piping_class', 'SIZE (IN)': 'size_inch' },
      ...called('iso_no', ...ISO_NO),
      ...called('revision', 'REV', 'REV.', 'REV NO', 'REV NO.'),
      ...{ ...called('line', 'LINE NO.', 'LINE NUMBER'), NPS: 'size_inch' },
    })
    expect(imports['spool_import']).toMatchObject({
      ...{ record_type: 'spool', mode: 'upsert', match: ['iso', 'spool_no'] },
    })
    expect(imports['spool_import']?.['columns']).toEqual({
      ...{ 'ISO NO': 'iso', SPOOL: 'spool_no', COMPANY: 'company' },
      ...called('iso', ...ISO_NO),
      ...{ ...called('spool_no', 'SPOOL NO.', 'SPOOL NUMBER'), SUBCONTRACTOR: 'company' },
    })
  })

  it('of the lists of welders, WPSs and PQRs are those of their own fields, without files and what is worked out', () => {
    expect(imports['welder_import']).toMatchObject({
      ...{ record_type: 'welder', mode: 'upsert', match: ['welder_no'] },
    })
    expect(imports['welder_import']?.['columns']).toEqual({
      ...{ 'WELDER NO': 'welder_no', 'COMPANY NO': 'company_no', NAME: 'name', COMPANY: 'company' },
      ...{ STATUS: 'status', NATIONALITY: 'nationality', WPS: 'qualified_wps' },
      ...called('welder_no', 'WELDER NO.', 'WELDER NUMBER', 'WELDER ID'),
      ...{ 'WELDER NAME': 'name', SUBCONTRACTOR: 'company' },
      ...called('qualified_wps', 'WPS NO', 'WPS NO.'),
    })
    // the number of a WPS and of a PQR belongs to its owner (62, 63)
    expect(imports['wps_import']).toMatchObject({
      ...{ record_type: 'wps', mode: 'upsert', match: ['wps_no', 'owner'] },
    })
    expect(imports['wps_import']?.['columns']).toEqual({
      ...{ 'WPS NO': 'wps_no', OWNER: 'owner', REVISION: 'revision', PROCESS: 'process' },
      ...called('owner', 'COMPANY', 'SUBCONTRACTOR'),
      ...{ 'BASE MATERIAL': 'base_material', 'MATERIAL GROUP': 'material_group' },
      ...{ 'PIPING CLASS': 'piping_classes', FILLER: 'filler', 'FILLER TYPE': 'filler_type' },
      ...{ 'THICKNESS MIN (MM)': 'thickness_min_mm', 'THICKNESS MAX (MM)': 'thickness_max_mm' },
      ...{ 'DIAMETER MIN (IN)': 'dia_min_inch', 'DIAMETER MAX (IN)': 'dia_max_inch' },
      ...{ PWHT: 'pwht', PQR: 'pqrs', 'APPROVAL DATE': 'approval_date', STATUS: 'status' },
      ...called('wps_no', 'WPS', 'WPS NO.', 'WPS NUMBER'),
      ...called('revision', 'REV', 'REV.', 'REV NO', 'REV NO.'),
      ...{ 'WELDING PROCESS': 'process', ...called('pqrs', 'PQR NO', 'PQR NO.') },
    })
    expect(imports['pqr_import']).toMatchObject({
      ...{ record_type: 'pqr', mode: 'upsert', match: ['pqr_no', 'owner'] },
    })
    expect(imports['pqr_import']?.['columns']).toEqual({
      ...{ 'PQR NO': 'pqr_no', OWNER: 'owner', PROCESS: 'process' },
      ...called('owner', 'COMPANY', 'SUBCONTRACTOR'),
      ...{ 'MATERIAL GROUP': 'material_group', 'TESTED THICKNESS (MM)': 'thickness_tested_mm' },
      ...{ 'THICKNESS MIN (MM)': 'thickness_min_mm', 'THICKNESS MAX (MM)': 'thickness_max_mm' },
      ...{ 'TESTED DIAMETER (IN)': 'dia_tested_inch', 'WELDING PROCESS': 'process' },
      ...called('pqr_no', 'PQR', 'PQR NO.', 'PQR NUMBER'),
    })
  })

  it('of a certificate come with its welder, and no table has a button for them (228)', () => {
    expect(imports['welder_import']?.['then']).toEqual({
      ...{ import: 'qualification_import', link: 'welder' },
    })
    expect(imports['qualification_import']).toMatchObject({
      ...{ record_type: 'qualification', mode: 'upsert', match: ['cert_no'] },
    })
    // 'NO', 'DATE' and 'STATUS' alone say nothing of a certificate in a list of welders
    expect(imports['qualification_import']?.['columns']).toEqual({
      ...called('cert_no', 'CERTIFICATE NO', 'CERTIFICATE NO.', 'CERTIFICATE NUMBER'),
      ...called('cert_no', 'CERT NO', 'CERT NO.', 'CERT. NO', 'CERT. NO.'),
      ...called('expiry_date', 'EXPIRY DATE', 'EXPIRATION DATE', 'VALID UNTIL'),
      ...called('expiry_date', 'CERTIFICATE EXPIRY DATE'),
      ...called('cert_date', 'CERTIFICATE DATE', 'CERT DATE', 'CERT. DATE'),
      ...called('processes', 'PROCESS', 'PROCESSES', 'WELDING PROCESS'),
      STANDARD: 'standard',
      ...called('material_groups', 'MATERIAL GROUP', 'MATERIAL GROUPS'),
      ...called('positions', 'POSITION', 'POSITIONS', 'WELDING POSITION'),
      ...{ 'THICKNESS MIN (MM)': 'thickness_min_mm', 'THICKNESS MAX (MM)': 'thickness_max_mm' },
      ...{ 'DIAMETER MIN (IN)': 'dia_min_inch', 'DIAMETER MAX (IN)': 'dia_max_inch' },
    })
    for (const [id, view] of Object.entries(at('views') as Record<string, JsonObject>))
      expect(view['imports'] ?? [], id).not.toContain('qualification_import')
    for (const [id, one] of Object.entries(imports))
      if (id !== 'welder_import') expect(one, id).not.toHaveProperty('then')
  })

  it('no import of the packages waits for an approval of the whole file', () => {
    for (const [id, one] of Object.entries(imports))
      expect(one, id).not.toHaveProperty('approval_roles')
  })
})

describe('what the file has and the program does not', () => {
  it('is opened from the weld log: lines, isometrics, spools and welders', () => {
    const {
      weld_log_import: log,
      isometric_import: sheets,
      spool_import: spools,
      ...others
    } = imports
    expect(log).toMatchObject({
      ...{ open: ['line', 'iso', 'spool', 'welders'], stand_in: { iso: 'line' } },
    })
    // an isometric names its line, a spool the isometric it is of; neither has another in its place
    expect(sheets?.['open']).toEqual(['line'])
    expect(spools?.['open']).toEqual(['iso'])
    for (const one of [sheets, spools]) expect(one).not.toHaveProperty('stand_in')
    for (const [id, one] of Object.entries(others)) {
      expect(one, id).not.toHaveProperty('open')
      expect(one, id).not.toHaveProperty('stand_in')
    }
  })

  it.each(['weld', 'spool', 'isometric', 'line'])(
    'whoever uploads a %s also opens one, the subcontractor apart',
    (type) => {
      const able = (action: 'create' | 'import'): readonly string[] =>
        ROLES.filter((role) => as(role).record(type, action) !== null)
      const wide = ['project_manager', 'welding_engineer', 'construction_engineer']
      expect(able('import')).toEqual(
        ROLES.filter((r) =>
          [...wide, ...(type === 'weld' ? ['subcon_quality', 'qc_engineer'] : [])].includes(r),
        ),
      )
      expect(able('create')).toEqual(expect.arrayContaining(wide))
      expect(able('create')).not.toContain('subcon_quality')
    },
  )

  it('a welder of the file has a number and a company; the name and the state come later', () => {
    const fields = at('record_types', 'welder', 'fields') as Record<string, JsonObject>
    const required = Object.keys(fields).filter((name) => fields[name]?.['required'] === true)
    expect(required).toEqual(['welder_no', 'company'])
    expect(fields['status']).not.toHaveProperty('default')
    for (const role of ['project_manager', 'welding_engineer'])
      expect(
        checkCreate(as(role), 'welder', { welder_no: 'K-014', company: THEM }),
        role,
      ).toMatchObject({ ok: true })
  })
})

describe('the results of the time before the program', () => {
  const fields = at('record_types', 'weld', 'field_groups', 'ndt', 'fields') as Record<
    string,
    JsonObject
  >

  it('are uploaded by three roles of the main contractor', () => {
    const uploaded = Object.keys(fields).filter((name) => fields[name]?.['importable'] === true)
    expect(uploaded.toSorted()).toEqual([
      ...['defect', 'defect_length_mm', 'defect_type', 'film_no', 'report', 'report_date'],
      ...['request', 'result', 'technique'],
    ])
    for (const name of uploaded)
      expect(fields[name]?.['editable_by'], name).toEqual([
        ...['project_manager', 'qc_engineer', 'welding_engineer'],
      ])
  })

  it('a VT result that is there is changed by four roles of the main contractor', () => {
    const plain = at('record_types', 'weld', 'fields') as Record<string, JsonObject>
    const guarded = Object.keys(plain).filter((name) => 'replace_by' in (plain[name] ?? {}))
    expect(guarded).toEqual(['vt_report_no', 'vt_date', 'vt_result'])
    const four = ['project_manager', 'qc_engineer', 'qc_inspector', 'welding_engineer']
    for (const name of guarded) expect(plain[name]?.['replace_by'], name).toEqual(four)
    // the others that write a weld fill in an empty one
    const writers = ROLES.filter((role) => as(role).record('weld', 'update') !== null)
    expect(writers.filter((role) => !four.includes(role)).toSorted()).toEqual([
      ...['construction_engineer', 'subcon_quality'],
    ])
    for (const role of ['construction_engineer', 'subcon_quality'])
      for (const name of guarded)
        expect(
          compiled.roles.get(role)?.records.get('weld')?.writable.has(name),
          `${role} ${name}`,
        ).toBe(true)
  })

  it('the report, the date and the result of a VT wait for the approval together (237)', () => {
    const three = ['vt_date', 'vt_report_no', 'vt_result']
    expect(at('record_types', 'weld')['decided_together']).toEqual([three])
    for (const name of three) expect(decidedWith(compiled, 'weld', name), name).toEqual(three)
    // a result of the NDT waits by itself (235), and no other type has such a group
    expect(decidedWith(compiled, 'weld', 'ndt.result')).toEqual(['ndt.result'])
    expect([...compiled.decidedTogether.keys()]).toEqual(['weld'])
  })
})

describe('what is asked of the values', () => {
  const rules = at('rules') as unknown as readonly JsonObject[]
  const set = (field: string): object => ({ field, is_not: null })

  it('three checks warn and stop nothing, and an empty field is no doubt', () => {
    const warned = rules.filter((one) => one['else'] === 'warn')
    expect(warned.map(({ id, on, when, check }) => ({ id, on, when, check }))).toEqual([
      {
        ...{ id: 'check_vt_date', on: ['create', 'update'] },
        when: { all: [set('vt_date'), set('weld_date')] },
        check: { field: 'vt_date', gte: 'this.weld_date' },
      },
      {
        ...{ id: 'check_weld_date', on: ['create', 'update'] },
        when: { all: [set('weld_date'), set('fitup_date')] },
        check: { field: 'weld_date', gte: 'this.fitup_date' },
      },
      {
        ...{ id: 'check_diameter', on: ['create', 'update'], when: set('size_inch') },
        check: {
          all: [
            { field: 'size_inch', gt: 0 },
            { field: 'size_inch', lte: 60 },
          ],
        },
      },
    ])
  })

  it('two ready filters list the results without a report and the rejects', () => {
    const items = ['mt_pt', 'rt', 'ut', 'paut', 'pmi', 'ferrite', 'pwht', 'ht']
    const filters = at('views', 'weld_log_grid')['saved_filters'] as unknown as JsonObject[]
    expect(filters.slice(-2)).toEqual([
      {
        label: { tr: 'Raporu eksik', en: 'Report missing' },
        where: {
          any: items.map((item) => ({
            all: [
              set(`${item}.result`),
              {
                any: ['report', 'report_date'].map((name) => ({
                  ...{ field: `${item}.${name}`, is: null },
                })),
              },
            ],
          })),
        },
      },
      {
        label: { tr: 'Yüklenen retler', en: 'Uploaded rejects' },
        where: { any: items.map((item) => ({ field: `${item}.result`, is: 'rej' })) },
      },
    ])
  })

  it('a certificate may come without its process and its date, and a ready filter lists those (231)', () => {
    const fields = at('record_types', 'qualification', 'fields') as Record<string, JsonObject>
    const required = Object.keys(fields).filter((name) => fields[name]?.['required'] === true)
    expect(required).toEqual(['cert_no', 'welder', 'expiry_date'])
    const view = at('views', 'qualification_grid')
    // where the date is filled in: nothing else puts it in the table any more
    expect(view['columns']).toContain('cert_date')
    expect(view['saved_filters']).toEqual([
      {
        label: { tr: 'Eksik bilgi', en: 'Missing information' },
        where: { any: ['processes', 'cert_date'].map((name) => ({ field: name, is: null })) },
      },
    ])
  })

  it('and the weld goes on being ready for work', () => {
    expect(compileRecords(definition).types.get('weld')?.ready).toBe(true)
  })
})
