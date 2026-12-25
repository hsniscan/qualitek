/**
 * A made-up definition with one table of jobs and one of the rules about them, for the tests of viewDefinition. Every
 * field has a name of its own, so that a name found in an answer says which field it is of.
 */
import type { JsonObject } from '@qualitek/definition'
import type { FixtureOp } from '@qualitek/definition/testing'
import { compileAccess, compileRecords, effectiveAccess, viewDefinition } from '../src/index.ts'
import type { AccessPerson, ViewColumn, ViewDefinition } from '../src/index.ts'
import type { Runs } from '../src/access/readiness.ts'
import { change, DEFINITION, person, role } from './support.ts'

export const named = (text: string): { readonly tr: string; readonly en: string } => ({
  tr: `${text} tr`,
  en: `${text} en`,
})

const jobField = (name: string, set: object): FixtureOp => ({
  at: ['record_types', 'job', 'fields', name],
  set: { label: named(name), ...set },
})
const rename = (type: string, name: string): FixtureOp => ({
  at: ['record_types', type, 'fields', name, 'label'],
  set: named(name),
})
const NIGHT = named('night')
const place = (label: string, group?: object): object => ({
  label: named(label),
  ...(group === undefined ? {} : { group }),
})

/** Rules fill jobs and docs in from the rows of `spot`. */
const ruleOf = (id: string, type: string, field: string): object => ({
  ...{ id, module: 'site', label: named(id), on: ['create'], record_type: type },
  ...{ lookup: { table: 'spot', match: ['place'] }, do: [{ set: field, to: 'lookup.place' }] },
})
export const RULE_FOR_JOBS = ruleOf('rule_jobs', 'job', 'note')
export const RULE_FOR_DOCS = ruleOf('rule_docs', 'doc', 'title')

export const JOB_VIEW = {
  ...{ type: 'grid', module: 'jobs', label: named('job table'), record_type: 'job' },
  columns: [
    ...['job_no', 'note', 'cost', 'double_cost', 'mood', 'doc', 'doc.title'],
    ...['workers[0].name', 'workers[1].name', 'workers[1].nick', 'workers[2].name'],
    { group: 'checks', summary: ['result'] },
    ...['job_state', 'open_submitted_by', 'call_count', 'created_at', 'updated_by'],
  ],
  frozen: ['job_no'],
  filters: ['cost', 'mood', 'origin', 'job_state', 'updated_by', 'readings', 'pace'],
  sort: ['-cost', 'secret_order', 'job_no'],
  saved_filters: [
    { label: named('dear ones'), where: { field: 'cost', gt: 100 } },
    { label: named('noted ones'), where: { field: 'note', is_not: null } },
    { label: named('open ones'), where: { field: 'job_state', is: 'open:pending' } },
    { label: named('called ones'), where: { field: 'call_count', gt: 0 } },
  ],
  edit: 'inline',
} as const

const list = (id: string, items: readonly object[]): FixtureOp => ({
  at: ['option_lists', id],
  set: { module: 'jobs', label: named(id), items },
})

/** Jobs are written too: what a cell takes is hidden with its field. */
export const READS = {
  job: ['read', 'create', 'update'],
  spot: ['read'],
  person: ['read'],
  doc: ['read'],
  call: ['read'],
}

export const BASE: JsonObject = change(
  DEFINITION,
  ...['job_no', 'note', 'cost', 'double_cost', 'doc', 'origin'].map((name) => rename('job', name)),
  ...['call_count', 'readings'].map((name) => rename('job', name)),
  // no table here lists it: needed, it would be a column of whoever opens jobs (view-write.test.ts)
  { at: ['record_types', 'job', 'fields', 'owner', 'required'], remove: true },
  rename('person', 'name'),
  rename('doc', 'title'),
  { at: ['record_types', 'job', 'label'], set: named('job') },
  { at: ['record_types', 'doc', 'label'], set: named('doc type') },
  list('moods', [
    { id: 'sad', label: named('sad'), order: 2, active: false },
    { id: 'glad', label: named('glad'), order: 1, color: 'green' },
  ]),
  list('paces', [{ id: 'slow', label: named('slow') }]),
  list('unused', [{ id: 'nothing', label: named('nothing') }]),
  { at: ['option_lists', 'check_kinds', 'items', 0, 'short'], set: named('first kind') },
  jobField('mood', { type: 'choice', options: 'moods' }),
  jobField('pace', { type: 'choice', options: 'paces' }),
  jobField('secret_order', { type: 'number', unit: 'mm' }),
  jobField('workers', {
    ...{ type: 'link', to: 'person', many: true, max: 3, slots: true },
    slot_labels: [place('first', NIGHT), place('second', NIGHT), place('alone')],
  }),
  { at: ['record_types', 'person', 'fields', 'nick'], set: { type: 'text', label: named('nick') } },
  {
    at: ['record_types', 'job', 'field_groups', 'checks', 'fields', 'only_first'],
    set: { type: 'number', unit: '%', label: named('only_first'), only_for: ['k1'] },
  },
  ...['result', 'reason', 'sheet_no'].map((name) => ({
    at: ['record_types', 'job', 'field_groups', 'checks', 'fields', name, 'label'],
    set: named(name),
  })),
  { at: ['views', 'job_table'], set: JOB_VIEW },
  {
    at: ['views', 'rule_table'],
    set: {
      ...{ type: 'grid', module: 'site', label: named('rule table'), record_type: 'spot' },
      columns: ['spot_no', 'place'],
    },
  },
  { at: ['views', 'unlisted'], set: { ...JOB_VIEW, label: named('unlisted') } },
  { at: ['modules', 'jobs', 'menu'], set: ['job_table'] },
  { at: ['modules', 'site', 'menu'], set: ['rule_table'] },
  { at: ['rules'], set: [RULE_FOR_JOBS, RULE_FOR_DOCS] },
  { at: ['roles', 'reader'], set: role({ records: READS }) },
)

export const OWNER: Partial<AccessPerson> = { accountOwner: true, isMember: false, partyId: null }

export interface Asked {
  readonly view?: string
  readonly runs?: Runs
  readonly applied?: ReadonlySet<string>
  readonly person?: Partial<AccessPerson>
}

export function viewOf(
  definition: JsonObject,
  roles: readonly string[] = ['reader'],
  { view = 'job_table', runs, applied, person: more }: Asked = {},
): ViewDefinition | null {
  const access = effectiveAccess(compileAccess(definition), person(roles, more))
  const asked = {
    ...(runs === undefined ? {} : { runs }),
    ...(applied === undefined ? {} : { applied }),
    models: compileRecords(definition),
  }
  return viewDefinition(access, view, asked)?.view ?? null
}

/** For a test that is about what is in it. */
export function shown(...asked: Parameters<typeof viewOf>): ViewDefinition {
  const view = viewOf(...asked)
  if (view === null) throw new Error('the person has no such table')
  return view
}

export const columnIn = (view: ViewDefinition, path: string): ViewColumn => {
  const found = [...view.columns, ...(view.others ?? [])].find((column) => column.path === path)
  if (found === undefined) throw new Error(`no column ${path}`)
  return found
}

/** The job table with other parts, and a role that sees all of it but these fields. */
export const withJobView = (view: object, ...more: FixtureOp[]): JsonObject =>
  change(BASE, { at: ['views', 'job_table'], set: { ...JOB_VIEW, ...view } }, ...more)

export const hiding = (fields: Readonly<Record<string, readonly string[]>>): FixtureOp => ({
  at: ['roles', 'reader'],
  set: role({ records: READS, hidden_fields: fields }),
})
