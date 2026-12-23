/**
 * Made-up projects in a real database, for the tests of the SQL of the engine: records and links are written by the
 * owner as a test lists them and read back as the application role, with row level security on. All values are made up
 * (rule 9).
 */
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { createKysely, sql } from '@qualitek/db/query'
import type { RawBuilder, ScopedDb } from '@qualitek/db/query'
import { createScratchDatabase } from '@qualitek/db/testing'
import type { ScratchDatabase } from '@qualitek/db/testing'

export type Json = Readonly<Record<string, unknown>>

export interface TestRecord {
  readonly id: string
  readonly type: string
  readonly key: string
  readonly party: string | null
  readonly second: string | null
  readonly created: string | null
  readonly data: Json
  readonly deleted: boolean
}

export interface TestLink {
  readonly id: string
  readonly from: string
  readonly field: string
  readonly to: string
  readonly position: number
  readonly through: Json | null
  readonly deleted: boolean
}

/** Work given to a party. */
export interface TestAssignment {
  readonly id: string
  readonly record: string
  readonly party: string
  readonly deleted: boolean
}

export interface TestParty {
  readonly id: string
  readonly kind: string
}

export const record = (type: string, more: Partial<TestRecord> = {}): TestRecord => {
  const id = more.id ?? randomUUID()
  return {
    ...{ id, type, key: `${type} ${id}`, party: null, second: null, created: null },
    ...{ data: {}, deleted: false, ...more },
  }
}

export const link = (
  from: TestRecord,
  field: string,
  to: TestRecord,
  more: Partial<TestLink> = {},
): TestLink => ({
  ...{ id: randomUUID(), from: from.id, field, to: to.id },
  ...{ position: 0, through: null, deleted: false },
  ...more,
})

export const assignment = (
  { id }: TestRecord,
  party: string,
  more: Partial<TestAssignment> = {},
): TestAssignment => ({ id: randomUUID(), record: id, party, deleted: false, ...more })

export interface World {
  readonly accountId: string
  readonly projectId: string
  readonly userId: string
  readonly definitionVersionId: string
}

export interface TestDatabase {
  readonly owner: pg.Client
  /** A new project with these parties, in an account of its own. */
  readonly project: (parties: readonly TestParty[]) => Promise<World>
  readonly add: (
    world: World,
    records: readonly TestRecord[],
    links?: readonly TestLink[],
    assignments?: readonly TestAssignment[],
  ) => Promise<void>
  /** In the scope of the project, as the application role; commits. */
  readonly inScope: <T>(world: World, work: (tx: ScopedDb) => Promise<T>) => Promise<T>
  /** The same statement as the owner of the tables, whom no row level security stops; without a scope. */
  readonly asOwner: <T>(work: (tx: ScopedDb) => Promise<T>) => Promise<T>
  readonly close: () => Promise<void>
}

export async function insertAll(
  client: pg.Client,
  into: string,
  types: readonly string[],
  rows: readonly (readonly unknown[])[],
): Promise<void> {
  if (rows.length === 0) return
  const columns = types.map((_type, i) => rows.map((row) => row[i] ?? null))
  const list = types.map((type, i) => `$${String(i + 1)}::${type}[]`).join(', ')
  await client.query(`insert into ${into} select * from unnest(${list})`, columns)
}

async function newProject(client: pg.Client, parties: readonly TestParty[]): Promise<World> {
  const [accountId, projectId] = [randomUUID(), randomUUID()]
  const [userId, definitionVersionId] = [randomUUID(), randomUUID()]
  const run = (text: string, values: unknown[]): Promise<unknown> => client.query(text, values)
  await run(`insert into app_user (id, email, display_name) values ($1, $2, 'Test')`, [
    userId,
    `${userId}@example.test`,
  ])
  await run(`insert into account (id, name, created_by) values ($1, 'Test', $2)`, [
    accountId,
    userId,
  ])
  await run(`insert into project (id, account_id, name, created_by) values ($1, $2, 'Test', $3)`, [
    projectId,
    accountId,
    userId,
  ])
  await run(
    `insert into definition_version (id, account_id, project_id, version_no, schema_version, document,
                                     source, created_by)
     values ($1, $2, $3, 1, '1', '{}', 'screen', $4)`,
    [definitionVersionId, accountId, projectId, userId],
  )
  for (const { id, kind } of parties)
    await run(
      `insert into party (id, account_id, project_id, key, name, kind, created_by)
       values ($1::uuid, $2, $3, $1::text, $1::text, $4, $5)`,
      [id, accountId, projectId, kind, userId],
    )
  return { accountId, projectId, userId, definitionVersionId }
}

const RECORD_COLUMNS = {
  into: `record (id, account_id, project_id, type, key, party_id, second_party_id, created_party_id,
                 data, definition_version_id, created_by, updated_by, deleted_at, deleted_by)`,
  types: [
    ...['uuid', 'uuid', 'uuid', 'text', 'text', 'uuid', 'uuid', 'uuid'],
    ...['jsonb', 'uuid', 'uuid', 'uuid', 'timestamptz', 'uuid'],
  ],
}
const LINK_COLUMNS = {
  into: `record_link (id, account_id, project_id, from_id, field, to_id, position, through, created_by,
                      deleted_at, deleted_by)`,
  types: [
    ...['uuid', 'uuid', 'uuid', 'uuid', 'text', 'uuid', 'int', 'jsonb', 'uuid', 'timestamptz'],
    'uuid',
  ],
}
const ASSIGNMENT_COLUMNS = {
  into: `record_assignment (id, account_id, project_id, record_id, party_id, created_by, deleted_at, deleted_by)`,
  types: ['uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'uuid', 'timestamptz', 'uuid'],
}

async function add(
  client: pg.Client,
  { accountId, projectId, userId, definitionVersionId }: World,
  records: readonly TestRecord[],
  links: readonly TestLink[],
  assignments: readonly TestAssignment[],
): Promise<void> {
  const now = new Date()
  const gone = (deleted: boolean): unknown[] => (deleted ? [now, userId] : [null, null])
  await insertAll(
    client,
    RECORD_COLUMNS.into,
    RECORD_COLUMNS.types,
    records.map((r) => [
      ...[r.id, accountId, projectId, r.type, r.key, r.party, r.second, r.created],
      ...[JSON.stringify(r.data), definitionVersionId, userId, userId, ...gone(r.deleted)],
    ]),
  )
  await insertAll(
    client,
    LINK_COLUMNS.into,
    LINK_COLUMNS.types,
    links.map((l) => [
      ...[l.id, accountId, projectId, l.from, l.field, l.to, l.position],
      ...[l.through === null ? null : JSON.stringify(l.through), userId, ...gone(l.deleted)],
    ]),
  )
  await insertAll(
    client,
    ASSIGNMENT_COLUMNS.into,
    ASSIGNMENT_COLUMNS.types,
    assignments.map((a) => [
      ...[a.id, accountId, projectId, a.record, a.party, userId, ...gone(a.deleted)],
    ]),
  )
}

export async function openTestDatabase(): Promise<TestDatabase> {
  const scratch: ScratchDatabase = await createScratchDatabase()
  const owner = await scratch.owner()
  const pool = new pg.Pool({ ...scratch.appConfig, max: 1 })
  const kysely = createKysely(pool)
  const ownerPool = new pg.Pool({ ...scratch.ownerConfig, max: 1 })
  const ownerKysely = createKysely(ownerPool)
  return {
    owner,
    project: (parties) => newProject(owner, parties),
    add: (world, records, links = [], assignments = []) =>
      add(owner, world, records, links, assignments),
    inScope: ({ accountId, projectId }, work) =>
      kysely.transaction().execute(async (tx) => {
        await sql`select set_config('app.account_id', ${accountId}, true),
                         set_config('app.project_id', ${projectId}, true)`.execute(tx)
        // runInProjectScope wants a session; here the scope is the one written above
        return work(tx as unknown as ScopedDb)
      }),
    asOwner: (work) => ownerKysely.transaction().execute((tx) => work(tx as unknown as ScopedDb)),
    close: async () => {
      await pool.end()
      await ownerPool.end()
      await owner.end()
      await scratch.drop()
    },
  }
}

export async function rowsOf<T>(tx: ScopedDb, query: RawBuilder<unknown>): Promise<readonly T[]> {
  return (await sql<T>`${query}`.execute(tx)).rows
}

/** A statement as it is sent: the text and, apart from it, the parameters. */
export function textOf(query: RawBuilder<unknown>): {
  readonly text: string
  readonly values: unknown[]
} {
  const never = undefined as unknown as pg.Pool
  const { sql: text, parameters } = query.compile(createKysely(never))
  return { text, values: [...parameters] }
}
