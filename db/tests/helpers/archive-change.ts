// A made-up definition in which one column stands in every kind of place a column can be taken out of, and
// the same definition without it, written by hand (0033, decision 0031, "6b-2'nin tarifi", Adım 6).
// Neither is valid: only the parts the functions read are there. Every value is made up (rule 9).
import { plainRole } from './people.ts'

export type Part = Readonly<Record<string, unknown>>
type Step = string | number

export const TYPE = 'sample_record'
/** The column that goes. The other type has a field of the same name. */
export const AREA = 'area'

const put = (
  node: unknown,
  [step, ...more]: readonly Step[],
  to: (now: unknown) => unknown,
): unknown => {
  if (step === undefined) return to(node)
  if (Array.isArray(node)) {
    const all = node as readonly unknown[]
    return all.map((one, i) => (i === step ? put(one, more, to) : one))
  }
  const all = (node ?? {}) as Part
  const next = put(all[step], more, to)
  const others = Object.entries(all).filter(([key]) => key !== step)
  return Object.fromEntries(next === undefined ? others : [...others, [step, next]])
}
/** The document with something else at the end of the way; undefined takes it out. */
export const edited = (document: Part, way: readonly Step[], value: unknown): Part =>
  put(document, way, () => value) as Part
/** The document with another list at the end of the way. */
export const editedBy = (
  document: Part,
  way: readonly Step[],
  to: (now: readonly unknown[]) => unknown,
): Part => put(document, way, (now) => to(now as readonly unknown[])) as Part
/** The document with these in what stands at the end of the way. */
export const merged = (document: Part, way: readonly Step[], over: Part): Part =>
  put(document, way, (now) => ({ ...(now as Part), ...over })) as Part

const READS = { modules: ['sample'], records: { [TYPE]: ['read', 'update'] } }
export const inside = (over: Part = {}): Part =>
  plainRole({ ...READS, party_kind: 'main_contractor', ...over })
export const outside = (over: Part = {}): Part =>
  plainRole({ ...READS, party_kind: 'client', party_scope: 'own', ...over })
const only = (...fields: readonly string[]): Part => ({ [TYPE]: fields })

/** `boss` is the role an installation gives; it is of the house here, so that it may see the column. */
const BOSS = { definition: 'edit', manage_users: true, ai_spend: true }

export const WHOLE: Part = {
  schema_version: 1,
  project: { languages: ['tr', 'en'] },
  modules: { sample: {}, lab: {}, paint: {} },
  workflows: {
    sample_flow: { record_type: TYPE, steps: ['visit'] },
    other_flow: { record_type: 'other_record' },
  },
  record_types: {
    [TYPE]: {
      ...{ module: 'sample', label: { tr: 'Kayıt', en: 'Record' } },
      ...{ key: ['number'], party_field: 'company' },
      fields: {
        number: { type: 'text', required: true },
        company: { type: 'party' },
        parent: { type: 'link', to: TYPE },
        area: { type: 'choice', label: { tr: 'Alan', en: 'Area' }, required: false },
        note: { type: 'text' },
      },
      field_groups: { places: { repeat_over: 'sample_places' } },
    },
    other_record: {
      module: 'sample',
      fields: { number: {}, area: {}, sample: { type: 'link', to: TYPE } },
    },
  },
  views: {
    sample_table: {
      ...{ type: 'grid', record_type: TYPE, edit: 'inline', sort: ['number'] },
      columns: [
        'number',
        { group: 'places', summary: ['area'] },
        ...['area', 'parent.area', 'parent.area.label', 'note'],
      ],
      filters: ['area', 'area.label', 'note'],
      extensions: [
        { module: 'lab', fields: ['area'], filters: ['area'] },
        { module: 'paint', fields: ['note', 'area'], filters: ['area'] },
      ],
    },
    other_table: {
      ...{ type: 'grid', record_type: 'other_record' },
      columns: ['number', 'area', 'sample.area', 'sample[0].area', 'area.label'],
      filters: ['sample.area', 'area'],
    },
    sample_form: {
      ...{ type: 'form', record_type: TYPE },
      sections: [
        { label: { tr: 'a', en: 'a' }, fields: ['number', 'area'] },
        { fields: ['note', 'parent.area'] },
      ],
      extensions: [{ module: 'lab', fields: ['note', 'area'] }],
    },
    sample_queue: {
      ...{ type: 'queue', workflow: 'sample_flow', step: 'visit' },
      ...{ columns: ['number', 'area'], editable: ['note'] },
    },
    other_queue: {
      type: 'queue',
      workflow: 'other_flow',
      step: 'visit',
      columns: ['area', 'sample.area'],
    },
    sample_detail: {
      type: 'detail',
      record_type: TYPE,
      header: ['number'],
      sections: [{ fields: ['note', 'area'] }],
    },
    sample_board: { type: 'dashboard', columns: 2, filters: ['area'] },
  },
  imports: {
    sample_import: {
      ...{ record_type: TYPE, approve_roles: ['boss'] },
      columns: { No: 'number', Area: 'area', 'Area of the parent': 'parent.area' },
    },
    other_import: {
      record_type: 'other_record',
      columns: { No: 'number', Area: 'area', 'Area of the sample': 'sample.area' },
    },
  },
  roles: {
    boss: inside(BOSS),
    inside_hidden: inside({ hidden_fields: only('area') }),
    inside_reads_only: inside({
      readonly_fields: { ...only('note', 'area'), other_record: ['area'] },
    }),
    inside_listed: inside({ visible_fields: only('area', 'note') }),
    inside_not_listed: inside({ visible_fields: only('note') }),
    inside_no_records: inside({ records: {} }),
    outside_sees: outside(),
    outside_hidden: outside({ hidden_fields: only('note', 'area') }),
    outside_listed: outside({ visible_fields: only('area') }),
    outside_not_listed: outside({ visible_fields: only() }),
    outside_no_records: outside({ records: { other_record: ['read'] } }),
    outside_no_module: outside({ modules: ['lab'] }),
    outside_all_three: outside({
      ...{ hidden_fields: only('area'), readonly_fields: only('area') },
      visible_fields: only('area'),
    }),
  },
}

const was = (sees: boolean, listed: boolean, ...lists: readonly string[]): Part => ({
  ...{ sees, listed, in: lists },
})
/** What each role had of the column, by hand. */
export const HAD: Part = {
  boss: was(true, false),
  inside_hidden: was(false, false, 'hidden_fields'),
  inside_reads_only: was(true, false, 'readonly_fields'),
  inside_listed: was(true, true, 'visible_fields'),
  inside_not_listed: was(false, true),
  inside_no_records: was(false, false),
  outside_sees: was(true, false),
  outside_hidden: was(false, false, 'hidden_fields'),
  outside_listed: was(true, true, 'visible_fields'),
  outside_not_listed: was(false, true),
  outside_no_records: was(false, false),
  outside_no_module: was(false, false),
  outside_all_three: was(false, true, 'hidden_fields', 'readonly_fields', 'visible_fields'),
}
export const ENTRY: Part = {
  field: { type: 'choice', label: { tr: 'Alan', en: 'Area' }, required: false },
  places: [{ at: ['views', 'sample_table', 'columns'], entry: 'area', before: 'group:places' }],
  roles: HAD,
}

const LEFT: readonly (readonly [readonly Step[], unknown])[] = [
  [['record_types', TYPE, 'fields', 'area'], undefined],
  [['record_types', TYPE, 'archived_fields'], { area: ENTRY }],
  [
    ['views', 'sample_table', 'columns'],
    ['number', { group: 'places', summary: ['area'] }, 'note'],
  ],
  [['views', 'sample_table', 'filters'], ['note']],
  [['views', 'sample_table', 'extensions'], [{ module: 'paint', fields: ['note'] }]],
  [
    ['views', 'other_table', 'columns'],
    ['number', 'area', 'area.label'],
  ],
  [['views', 'other_table', 'filters'], ['area']],
  [['views', 'sample_form', 'sections', 0, 'fields'], ['number']],
  [['views', 'sample_form', 'sections', 1, 'fields'], ['note']],
  [['views', 'sample_form', 'extensions', 0, 'fields'], ['note']],
  [['views', 'sample_queue', 'columns'], ['number']],
  [['views', 'other_queue', 'columns'], ['area']],
  [['imports', 'sample_import', 'columns'], { No: 'number' }],
  [['imports', 'other_import', 'columns'], { No: 'number', Area: 'area' }],
  [['roles', 'inside_hidden', 'hidden_fields'], only()],
  [['roles', 'inside_reads_only', 'readonly_fields'], { ...only('note'), other_record: ['area'] }],
  [['roles', 'inside_listed', 'visible_fields'], only('note')],
  [['roles', 'outside_hidden', 'hidden_fields'], only('note')],
  [['roles', 'outside_listed', 'visible_fields'], only()],
  [['roles', 'outside_all_three', 'hidden_fields'], only()],
  [['roles', 'outside_all_three', 'readonly_fields'], only()],
  [['roles', 'outside_all_three', 'visible_fields'], only()],
]
/** The definition when the column is in the archive. */
export const AWAY: Part = LEFT.reduce((now, [way, value]) => edited(now, way, value), WHOLE)
