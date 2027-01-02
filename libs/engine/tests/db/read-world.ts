/**
 * What the reading of records (decision 0019 §1, §7) is tested on: the definition of the filter tests with the types of
 * ../records/made-up.ts, whose fields are of every type, and the rows beside a record that say who did what: people
 * with names and memberships, operations, table rows and earlier keys. Everything is made up (rule 9).
 */
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import type { ScopedDb } from '@qualitek/db/query'
import {
  compileAccess,
  compileRecords,
  effectiveAccess,
  readRecord,
  readRecords,
} from '../../src/index.ts'
import type { Access, AccessPerson, ReadFields, ReadRecord, SingleRecord } from '../../src/index.ts'
import { f, MADE_UP } from '../records/made-up.ts'
import { change, person, role, US } from '../support.ts'
import { FILTER_DEFINITION, TYPES } from './definition.ts'
import { insertAll } from './world.ts'
import type { TestRecord, World } from './world.ts'

const NEW_TYPES = ['thing', 'box', 'part']
const reads = Object.fromEntries([...TYPES, ...NEW_TYPES].map((type) => [type, ['read', 'export']]))
const field = (type: string, name: string, set: object): { at: string[]; set: object } => ({
  at: ['record_types', type, 'fields', name],
  set,
})

export const READ_DEFINITION = change(
  FILTER_DEFINITION,
  ...MADE_UP,
  field('job', 'uploader', f('user')),
  field('job', 'checker', f('party')),
  field('job', 'places', f('link', { to: 'person', many: true, max: 4, slots: true })),
  field('thing', 'origin', f('link', { to: 'job' })),
  field('thing', 'secret', f('text')),
  // the new types too: box and part are nobody's, so a narrow role sees none of them
  { at: ['roles', 'near'], set: role({ party_scope: 'own', records: reads }) },
  { at: ['roles', 'far'], set: role({ party_scope: 'assigned', records: reads }) },
  { at: ['roles', 'all'], set: role({ records: reads, hidden_fields: { thing: ['secret'] } }) },
  // every thing, and nothing of the other types
  {
    at: ['roles', 'all_things'],
    set: role({ records: { thing: ['read'], box: ['read'], part: ['read'] } }),
  },
)

export const COMPILED = compileAccess(READ_DEFINITION)
export const MODELS = compileRecords(READ_DEFINITION)

export const access = (roleKeys: readonly string[], more: Partial<AccessPerson> = {}): Access =>
  effectiveAccess(COMPILED, person(roleKeys, { partyId: US, ...more }))

/** Who asks, as the server knows them. */
export interface Asking {
  readonly access: Access
  readonly userId: string
}

export async function readAll(
  tx: ScopedDb,
  world: World,
  { access: who, userId }: Asking,
  [type, ids]: readonly [string, readonly string[]],
  {
    fields,
    models = MODELS,
  }: { readonly fields?: ReadFields; readonly models?: typeof MODELS } = {},
): Promise<readonly ReadRecord[]> {
  const grant = who.record(type, 'read')
  if (grant === null) return []
  return readRecords(tx, { access: who, models, userId, at: world }, grant, ids, fields)
}

export async function readOne(
  tx: ScopedDb,
  world: World,
  { access: who, userId }: Asking,
  [type, id]: readonly [string, string],
): Promise<SingleRecord | null> {
  const grant = who.record(type, 'read')
  if (grant === null) return null
  return readRecord(tx, { access: who, models: MODELS, userId, at: world }, grant, id)
}

export interface TestPerson {
  readonly id: string
  readonly name: string
  /** Undefined: never in the project, and so without a name in it. */
  readonly party?: string | null
  readonly active?: boolean
}

/** Users with their names, and their memberships. */
export async function addPeople(
  owner: pg.Client,
  { accountId, projectId, userId }: World,
  people: readonly TestPerson[],
): Promise<void> {
  await owner.query(
    `insert into app_user (id, email, display_name)
     select id, id || '@example.test', name from unnest($1::uuid[], $2::text[]) u (id, name)`,
    [people.map(({ id }) => id), people.map(({ name }) => name)],
  )
  const members = people.filter(({ party }) => party !== undefined)
  await insertAll(
    owner,
    'project_member (account_id, project_id, user_id, party_id, active, created_by)',
    ['uuid', 'uuid', 'uuid', 'uuid', 'boolean', 'uuid'],
    members.map(({ id, party, active }) => [
      ...[accountId, projectId, id, party, active ?? true, userId],
    ]),
  )
}

export const nameParty = (
  owner: pg.Client,
  id: string,
  key: string,
  name: string,
): Promise<unknown> =>
  owner.query('update party set key = $2, name = $3 where id = $1', [id, key, name])

export interface Hands {
  readonly record: string
  readonly created: string
  readonly updated: string
}

/** Who opened a record and who changed it last. */
export const setPeople = (owner: pg.Client, all: readonly Hands[]): Promise<unknown> =>
  owner.query(
    `update record r set created_by = u.created, updated_by = u.updated
       from unnest($1::uuid[], $2::uuid[], $3::uuid[]) u (id, created, updated) where r.id = u.id`,
    [all.map((r) => r.record), all.map((r) => r.created), all.map((r) => r.updated)],
  )

export interface Change {
  readonly record: Pick<TestRecord, 'id' | 'type'>
  readonly by: string
  /** The company of the person that day. */
  readonly party: string | null
}

/** An operation for each change, in this order; every one writes one field. */
export async function addChanges(
  owner: pg.Client,
  { accountId, projectId, definitionVersionId }: World,
  changes: readonly Change[],
): Promise<void> {
  const all = changes.map((c) => ({ ...c, id: randomUUID() }))
  await insertAll(
    owner,
    `operation (id, account_id, project_id, kind, actor_id, created_by, actor_party_id,
                definition_version_id)`,
    ['uuid', 'uuid', 'uuid', 'text', 'uuid', 'uuid', 'uuid', 'uuid'],
    all.map(({ id, by, party }) => [
      ...[id, accountId, projectId, 'edit', by, by, party, definitionVersionId],
    ]),
  )
  await insertAll(
    owner,
    `record_change (account_id, project_id, created_by, operation_id, record_id, record_type, path,
                    new_value)`,
    ['uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'text', 'text', 'jsonb'],
    all.map(({ id, by, record }, n) => [
      ...[accountId, projectId, by, id, record.id, record.type, 'note', String(n + 1)],
    ]),
  )
}

export interface TestTableRow {
  readonly record: string
  readonly field: string
  readonly key: string
  readonly position: number
  readonly data: object
  readonly deleted?: boolean
}

export const addRows = (
  owner: pg.Client,
  { accountId, projectId, userId }: World,
  rows: readonly TestTableRow[],
): Promise<void> =>
  insertAll(
    owner,
    `record_row (id, account_id, project_id, record_id, field, row_key, position, data, created_by,
                 deleted_at, deleted_by)`,
    [
      ...['uuid', 'uuid', 'uuid', 'uuid', 'text', 'text', 'int', 'jsonb', 'uuid', 'timestamptz'],
      'uuid',
    ],
    rows.map((r) => [
      ...[randomUUID(), accountId, projectId, r.record, r.field, r.key, r.position],
      ...[JSON.stringify(r.data), userId, ...(r.deleted ? [new Date(), userId] : [null, null])],
    ]),
  )

/** Earlier keys of a record, the oldest first. */
export async function addKeys(
  owner: pg.Client,
  { accountId, projectId, userId, definitionVersionId }: World,
  { id }: TestRecord,
  keys: readonly string[],
): Promise<void> {
  const operation = randomUUID()
  await owner.query(
    `insert into operation (id, account_id, project_id, kind, actor_id, created_by, definition_version_id)
     values ($1, $2, $3, 'edit', $4, $4, $5)`,
    [operation, accountId, projectId, userId, definitionVersionId],
  )
  for (const [n, key] of keys.entries())
    await owner.query(
      `insert into record_key_history (account_id, project_id, record_id, old_key, operation_id, created_by,
                                       changed_at)
       values ($1, $2, $3, $4, $5, $6, now() - interval '1 day' + $7 * interval '1 minute')`,
      [accountId, projectId, id, key, operation, userId, n],
    )
}
