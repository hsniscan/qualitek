/**
 * What the lists (decision 0019 §1, records/read/list-records.ts) are tested on: 'thing' with a field of every type, and
 * what a person may know of a record worked out in memory by rules written here, so that `evaluate` can be asked the same
 * question as the database. Everything is made up (rule 9).
 */
import { storedValue } from '../../src/records/model/stored.ts'
import { ownField } from '../../src/records/model/paths.ts'
import type { PartField } from '../../src/records/model/types.ts'
import { compileAccess, compileRecords, effectiveAccess, listRecords } from '../../src/index.ts'
import type {
  Access,
  AccessPerson,
  ListedRecord,
  ListRefused,
  ListRequest,
  ReadValue,
  RecordCount,
  RecordPage,
} from '../../src/index.ts'
import { countRecords } from '../../src/index.ts'
import type { JsonValue } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { ScopedDb } from '@qualitek/db/query'
import { f } from '../records/made-up.ts'
import { change, person, role } from '../support.ts'
import { READ_DEFINITION } from './read-world.ts'
import type { Hands, TestPerson } from './read-world.ts'
import type { Json, TestLink, TestRecord, World } from './world.ts'

const label = { tr: 'x', en: 'x' }
const TYPES = ['thing', 'box', 'part', 'paper', 'scrap']
const reads = Object.fromEntries(TYPES.map((type) => [type, ['read']]))
/** Its owner stands in its number. */
const PAPER = {
  ...{
    label,
    module: 'jobs',
    key: ['paper_no', 'holder'],
    key_history: true,
    party_field: 'holder',
  },
  fields: { paper_no: f('text', { required: true }), holder: f('party') },
}
/** Without a number. */
const SCRAP = { label, module: 'jobs', party_field: 'finder', fields: { finder: f('party') } }

/** What is gathered from other records and what a file may have written in its place (decision 0034 §5). */
const loaded = (field: string): object =>
  f('rollup', {
    ...{ from: 'thing.twin', aggregate: 'latest', field, order_by: 'day' },
    ...{ importable: true, editable_by: ['every'] },
  })

export const LIST_DEFINITION = change(
  READ_DEFINITION,
  ...['day', 'colour', 'weight', 'mark', 'thing_seq'].map((field) => ({
    at: ['record_types', 'thing', 'fields', `loaded_${field}`],
    set: loaded(field),
  })),
  {
    at: ['record_types', 'thing', 'field_groups', 'ends', 'fields', 'loaded_day'],
    set: loaded('day'),
  },
  { at: ['record_types', 'paper'], set: PAPER },
  { at: ['record_types', 'scrap'], set: SCRAP },
  {
    at: ['record_types', 'thing', 'fields', 'others'],
    set: f('link', { to: 'thing', many: true }),
  },
  {
    at: ['roles', 'near_things'],
    set: role({ party_scope: 'own', records: reads, hidden_fields: { thing: ['secret'] } }),
  },
  { at: ['roles', 'every'], set: role({ records: reads }) },
  {
    at: ['roles', 'near_deletes'],
    set: role({ party_scope: 'own', records: { ...reads, thing: ['read', 'delete'] } }),
  },
  { at: ['roles', 'all_deletes'], set: role({ records: { ...reads, thing: ['read', 'delete'] } }) },
)
const COMPILED = compileAccess(LIST_DEFINITION)
export const LIST_MODELS = compileRecords(LIST_DEFINITION)

export const listAccess = (
  roles: readonly string[],
  more: Partial<AccessPerson>,
  compiled = COMPILED,
): Access => effectiveAccess(compiled, person(roles, more))

export interface Lister {
  readonly access: Access
  readonly userId: string
  /** Of another definition than LIST_DEFINITION. */
  readonly models?: typeof LIST_MODELS
}

const readerOf = (
  world: World,
  { access, userId, models = LIST_MODELS }: Lister,
): Parameters<typeof listRecords>[1] => ({ access, userId, models, at: world })

/** `bin`: the deleted records. */
export function grantsOf(
  { access }: Lister,
  bin = false,
  type = 'thing',
): Parameters<typeof listRecords>[2] {
  const [read, remove] = [access.record(type, 'read'), access.record(type, 'delete')]
  if (read === null || (bin && remove === null)) throw new Error('no grant')
  return { read, ...(bin && remove !== null ? { bin: remove } : {}) }
}

export type Asked = Partial<ListRequest> & { readonly bin?: boolean; readonly type?: string }

export const list = (
  tx: ScopedDb,
  world: World,
  who: Lister,
  { bin, type, ...request }: Asked = {},
): Promise<RecordPage | ListRefused> =>
  listRecords(tx, readerOf(world, who), grantsOf(who, bin, type), {
    ...{ columns: [], sort: [], offset: 0, limit: 200 },
    ...request,
  })

export const count = (
  tx: ScopedDb,
  world: World,
  who: Lister,
  { bin, type, ...request }: Asked = {},
): Promise<RecordCount | ListRefused> =>
  countRecords(tx, readerOf(world, who), grantsOf(who, bin, type), request)

export function rowsOfPage(page: RecordPage | ListRefused): readonly ListedRecord[] {
  if (!page.ok) throw new Error(`refused: ${page.code}`)
  return page.rows
}

// ----------------------------------------------------------------------------- the same in memory
export interface Known {
  readonly records: readonly TestRecord[]
  readonly links: readonly TestLink[]
  readonly people: readonly TestPerson[]
  readonly hands: readonly Hands[]
  readonly openedAt: string
}

/** Who asks: of one company, or whoever sees every record (`us` null). */
export interface Me {
  readonly id: string
  readonly us: string | null
}

const OF_EVERY_RECORD = ['created_at', 'created_by', 'updated_at', 'updated_by']

/** What `who` is told of the values of a record, by path; a link gives the ids of the records that are seen. */
export function valuesIn(
  { records, links, people, hands, openedAt }: Known,
  { id: me, us }: Me,
): { readonly sees: (r: TestRecord) => boolean; readonly read: (r: TestRecord) => ReadValue } {
  const byId = new Map(records.map((r) => [r.id, r]))
  // box is a type of nobody's: a company sees none of them
  const sees = (r: TestRecord): boolean => !r.deleted && (us === null || r.party === us)
  const partyOf = new Map(people.map(({ id, party }) => [id, party]))
  const told = (id: string, isOurs: boolean): string =>
    us === null || id === me || isOurs ? id : 'somebody else'
  const every = (r: TestRecord, name: string): JsonValue => {
    const { created, updated } = hands.find(({ record }) => record === r.id) as Hands
    if (name === 'created_by') return told(created, r.created === us)
    return name === 'updated_by' ? told(updated, false) : openedAt
  }
  const own = (r: TestRecord, path: string): JsonValue | undefined => {
    if (OF_EVERY_RECORD.includes(path)) return every(r, path)
    const model = LIST_MODELS.types.get(r.type)
    const found = model && ownField(model, path)
    if (!found) throw new Error(`no field ${path}`)
    const { field, item } = found
    const data = r.data as Json & { readonly [name: string]: JsonValue }
    const [head = '', part = ''] = field.path.split('.')
    const raw = item === null ? data[head] : get(get(data[head], item), part)
    const value = storedValue(field as PartField, raw)
    return field.type === 'user' && typeof value === 'string'
      ? told(value, partyOf.get(value) === us)
      : value
  }
  const targets = (r: TestRecord, field: string): TestRecord[] =>
    links
      .filter((l) => !l.deleted && l.from === r.id && l.field === field)
      .map((l) => byId.get(l.to) as TestRecord)
      .filter(sees)
  const read =
    (r: TestRecord): ReadValue =>
    (path) => {
      const [head = '', ...rest] = path.split('.')
      const field = LIST_MODELS.types.get(r.type)?.fields.get(head)
      if (field?.type !== 'link') return own(r, path)
      const all = targets(r, head)
      if (rest.length === 0) return all.map(({ id }) => id)
      return all.flatMap((t) => (read(t)(rest.join('.')) ?? []) as JsonValue)
    }
  return { sees, read }
}
