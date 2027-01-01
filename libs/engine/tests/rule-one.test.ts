// The engine and the server know no package, module, record type, workflow, step, role, view or field by name (rule 1;
// decision 0014 §1): the ids of the real packages are looked for in every string and property name of their source.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { sourceWords } from './source-words.ts'
import { readRealDefinition, ROOT } from './support.ts'

type Reasons = Readonly<Record<string, string>>

/**
 * Plain words a package uses as an id and the source for something of its own. Only words that say nothing about a
 * trade belong here, each with what it is in the source; one that is no longer needed fails the test.
 */
const FIELD_TYPE = 'a type of field in the schema'
const ENGINE_WORDS: Reasons = {
  action: 'what a grant is for',
  actions: 'what a role may do with a record type',
  accepted: 'the answer to a value that waited for a yes',
  active: 'the roles that count',
  change: 'what is asked for, and what happens to a role',
  closed: 'fields left out on one row, and fields nobody writes',
  date: FIELD_TYPE,
  description: 'a part of a role in the schema',
  drawing: FIELD_TYPE,
  file: FIELD_TYPE,
  inspection_plans: 'the key the schema keeps among the workflows',
  kind: 'which variant of a type of the engine it is',
  location: FIELD_TYPE,
  name: 'of a field, while its record type is read',
  note: 'why a value that waited was turned down',
  open: 'a request with questions left, an operation that can still be undone, a path seen on every record',
  owner: 'the party a record belongs to, whatever its field is called',
  percent: 'a way to add up in the schema',
  position: 'the column that orders the links of a field',
  request: 'what a client sends, which asks once however often it comes',
  report: 'one of the kinds of place that keep a column from being taken away',
  scope: 'which records a role reaches',
  status: 'how far an upload has come',
  summary: 'what a view shows of a group that opens folded',
  source: 'how a value of a condition begins that reads the record a rule started from',
  task: 'an action of a rule in the schema',
  test: 'of a regular expression, a name of JavaScript',
  value: 'one kind of field',
}
const ACCOUNT = 'the state of an account, a membership or an invitation'
const PLATFORM = 'a name of HTTP, JavaScript or a library'
const API_WORDS: Reasons = {
  apply: 'the end of an address: putting the rules to the records that stand',
  accept: 'the route that accepts an invitation',
  accepted: ACCOUNT,
  action: 'what was done to a membership',
  actions: 'what a person may do with a record type',
  active: ACCOUNT,
  change: 'a word in the placeholder of the secret',
  closed: ACCOUNT,
  close: PLATFORM,
  date: PLATFORM,
  description: 'a part of a role in the definition',
  email: 'of a user',
  file: 'a word in a message about the lock file',
  kind: 'which variant of a type of the server it is',
  method: PLATFORM,
  name: 'of an account, a project, a person or a party',
  note: 'why a value that waited was turned down',
  open: ACCOUNT,
  owner: 'who owns the account; a level of the people of a project',
  request: 'a word in the log',
  result: 'of reading one value of a request',
  scope: 'the project scope of a request',
  source: 'the files a package is read from; where a version came from',
  status: 'of HTTP, a project or an account',
  suspended: ACCOUNT,
  test: PLATFORM,
  third_party: 'one of the kinds of party of the platform',
  value: 'what was read from a request',
}

const keysOf = (v: JsonValue | undefined): string[] =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.keys(v) : []
const valuesOf = (v: JsonValue | undefined): JsonObject[] =>
  (Array.isArray(v) ? v : Object.values((v ?? {}) as JsonObject)) as JsonObject[]
/** A state is written as its id or as an object that has one. */
const idOf = (v: JsonValue | undefined): string[] => {
  const id = typeof v === 'object' && v !== null ? (v as JsonObject)['id'] : v
  return typeof id === 'string' ? [id] : []
}

function fieldIds(fields: JsonValue | undefined): string[] {
  const inner = valuesOf(fields).flatMap((f) => [...keysOf(f['through']), ...keysOf(f['columns'])])
  return [...keysOf(fields), ...inner]
}

function workflowIds(workflow: JsonObject): string[] {
  const held = workflow['held_by'] as JsonObject | undefined
  return [
    ...idOf(workflow['state_field']),
    ...idOf(held?.['field']),
    ...[...valuesOf(workflow['steps']), ...valuesOf(workflow['states'])].flatMap(idOf),
  ]
}

const NAMED = [
  ...['modules', 'record_types', 'workflows', 'roles', 'metrics', 'option_lists'],
  ...['views', 'templates'],
]

/** Every id the packages give something, but for the items of option lists: those are values, not names. */
function packageIds(d: JsonObject): Set<string> {
  // the inspection plans stand among the workflows and are not one
  const workflows = Object.entries(d['workflows'] as JsonObject)
    .filter(([id]) => id !== 'inspection_plans')
    .map(([, workflow]) => workflow as JsonObject)
  return new Set([
    ...NAMED.flatMap((part) => keysOf(d[part])),
    ...valuesOf(d['record_types']).flatMap((t) => [
      ...fieldIds(t['fields']),
      ...keysOf(t['field_groups']),
      ...valuesOf(t['field_groups']).flatMap((g) => fieldIds(g['fields'])),
    ]),
    ...workflows.flatMap(workflowIds),
    ...keysOf((d['project'] as JsonObject)['packages']),
  ])
}

const ids = packageIds(readRealDefinition())
const found = (text: string): string[] => sourceWords(text).filter((word) => ids.has(word))

/** Ids written in the source files of a folder, without its tests, and in which files. */
function idsIn(...folder: string[]): ReadonlyMap<string, readonly string[]> {
  const root = join(ROOT, ...folder)
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.startsWith('test-support/'))
  expect(files.length).toBeGreaterThan(12)
  const hits = files.flatMap((file) =>
    [...new Set(found(readFileSync(join(root, file), 'utf8')))].map((id) => ({ id, file })),
  )
  const byId = Map.groupBy(hits, ({ id }) => id)
  return new Map([...byId].map(([id, all]) => [id, all.map(({ file }) => file)]))
}

describe('no id of a real package is written in the source', () => {
  it.each([
    ['the engine', ['libs', 'engine', 'src'], ENGINE_WORDS],
    ['the server', ['apps', 'api', 'src'], API_WORDS],
  ] as const)('of %s', (_name, folder, allowed) => {
    const hits = [...idsIn(...folder)]
    const wrong = hits.filter(([id]) => !Object.hasOwn(allowed, id))
    expect(wrong.map(([id, files]) => `${id}: ${files.join(', ')}`)).toEqual([])
    const unused = Object.keys(allowed).filter((word) => !hits.some(([id]) => id === word))
    expect(unused).toEqual([])
  })
})

describe('the search', () => {
  it('knows the ids of every part of a package', () => {
    expect(ids.size).toBeGreaterThan(500)
    const samples = [
      ...['welding', 'weld_log', 'weld', 'weld_inspection', 'fitup', 'qc_inspector', 'ncr_grid'],
      ...['weld_no', 'ndt', 'inspection_state', 'current_holder'],
    ]
    expect(samples.filter((id) => !ids.has(id))).toEqual([])
  })

  it('finds one in a string, a template and the code inside it, a key and an access', () => {
    expect(found("if (type === 'weld') return `x.spool`")).toEqual(['weld', 'spool'])
    const template = 'const x = `a ${f("weld")} b ${y.spool} fitup`'
    expect(found(template)).toEqual(['weld', 'spool', 'fitup'])
    expect(found('const x = { weld: 1, "spool": 2, fitup }')).toEqual(['weld', 'spool', 'fitup'])
    expect(found('const x = row.weld_no ?? row?.weldNo ?? row["weld_no"]')).toHaveLength(3)
    expect(found('const { weld, spool: s } = row')).toEqual(['weld', 'spool'])
    expect(found('interface X { weld: string } type Y = "spool"')).toEqual(['weld', 'spool'])
    expect(found('const x = /^fitup$/u')).toEqual(['fitup'])
  })

  it('leaves comments, module paths and names of variables out', () => {
    expect(found("// weld\n/* spool */ import x from './weld.ts'; const spool = x")).toEqual([])
  })
})
