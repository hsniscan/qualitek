/**
 * A made-up project that people write into, for the tests of the writer: real sessions, real scopes and as many
 * connections as writers, because what the writer promises depends on who else is writing. All values are made up
 * (rule 9).
 */
import { randomBytes, randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import pg from 'pg'
import { createKysely, runInProjectScope } from '@qualitek/db/query'
import type { ProjectWait, ScopedDb } from '@qualitek/db/query'
import { createScratchDatabase } from '@qualitek/db/testing'
import { compileAccess, compileRecords, effectiveAccess, undoOperation } from '../../src/index.ts'
import type { Undid } from '../../src/index.ts'
import { writeRecords, recordWriter } from '../../src/records/write/index.ts'
import type { NewRow, RecordWriter, RequestRow, Wrote } from '../../src/records/write/index.ts'
import { f, RECORDS } from '../records/made-up.ts'
import { change, role } from '../support.ts'

const label = { tr: 'x', en: 'x' }
const WRITTEN = ['thing', 'part', 'box', 'ticket', 'person', 'doc', 'job'] as const
const opens = Object.fromEntries(WRITTEN.map((t) => [t, ['read', 'create', 'update', 'delete']]))
const starts = Object.fromEntries(WRITTEN.map((t) => [t, ['read', 'create', 'update']]))

/**
 * The records of the model tests with somebody to write them. 'box' belongs to a party, so that a narrow role does not
 * see every one; 'ticket' is named by its automatic number and may point to a thing, to the
 * box that stands in and to another ticket.
 */
export const WRITE_DEFINITION: JsonObject = change(
  RECORDS,
  { at: ['record_types', 'box', 'fields', 'holder'], set: f('party') },
  { at: ['record_types', 'box', 'party_field'], set: 'holder' },
  {
    at: ['record_types', 'ticket'],
    set: {
      ...{ label, module: 'jobs', key: ['ticket_no'] },
      fields: {
        ticket_no: f('sequence', { pattern: 'TK-{000}' }),
        title: f('text', { required: true }),
        about: f('link', { to: 'thing' }),
        after: f('link', { to: 'ticket' }),
        shelf: f('link', { to: 'box' }),
      },
    },
  },
  // without a key: named by its id
  {
    at: ['record_types', 'scrap'],
    set: {
      label,
      module: 'jobs',
      fields: {
        ...{ words: f('text'), of: f('link', { to: 'ticket' }) },
        // what every object has by itself
        constructor: f('text'),
      },
    },
  },
  // work that is given to a party
  {
    at: ['record_types', 'errand'],
    set: {
      ...{ label, module: 'jobs', key: ['errand_no'], party_field: 'sender' },
      party_access: { assignable: ['subcontractor'] },
      fields: {
        errand_no: f('text', { required: true }),
        sender: f('party'),
        words: f('text'),
      },
    },
  },
  // of no company but the one that helps
  {
    at: ['record_types', 'favor'],
    set: {
      ...{ label, module: 'jobs', key: ['favor_no'], party_access: { field: 'helper' } },
      fields: { favor_no: f('text', { required: true }), helper: f('party') },
    },
  },
  {
    at: ['roles', 'opener'],
    set: role({
      records: {
        ...{ ...opens, scrap: ['read', 'create', 'update'] },
        errand: ['read', 'create', 'update', 'delete', 'assign'],
      },
    }),
  },
  // who may not delete
  {
    at: ['roles', 'starter'],
    set: role({ records: { ...starts, errand: ['read', 'update'], favor: ['read', 'create'] } }),
  },
  // sees nothing of what points to a box
  { at: ['roles', 'box_starter'], set: role({ records: { box: ['read', 'create'] } }) },
  // of what points to a box they see the parts, and not the tickets
  {
    at: ['roles', 'part_starter'],
    set: role({ records: { box: ['read', 'create'], part: ['read', 'create'] } }),
  },
  { at: ['roles', 'only_starter'], set: role({ records: { ...starts, box: ['read', 'create'] } }) },
  {
    at: ['roles', 'near_starter'],
    set: role({ party_scope: 'own', records: { ...starts, favor: ['read', 'create'] } }),
  },
  // sees and opens the work of others, as whoever it was given to
  {
    at: ['roles', 'sent_starter'],
    set: role({ party_scope: 'assigned', records: { errand: ['read', 'create'] } }),
  },
  { at: ['roles', 'near_opener'], set: role({ party_scope: 'own', records: opens }) },
  {
    at: ['roles', 'blind_opener'],
    set: role({ records: opens, hidden_fields: { thing: ['crew.hours', 'reason', 'remark'] } }),
  },
  {
    at: ['roles', 'friendless'],
    set: role({ records: opens, hidden_fields: { thing: ['friends'] } }),
  },
  { at: ['roles', 'onlooker'], set: role({ records: { thing: ['read'] } }) },
)
export const ACCESS = compileAccess(WRITE_DEFINITION)
export const MODELS = compileRecords(WRITE_DEFINITION)

export interface Writer {
  readonly userId: string
  readonly token: Buffer
}

export interface WriteProject {
  readonly accountId: string
  readonly projectId: string
  readonly versionId: string
  readonly us: string
  readonly them: string
}

export type Work<T> = (tx: ScopedDb, writer: RecordWriter) => Promise<T>

export interface WriteDatabase {
  /** Whom no row level security stops; for looking and for standing in the way. */
  readonly owner: pg.Client
  readonly another: () => Promise<pg.Client>
  readonly project: () => Promise<WriteProject>
  readonly person: (
    at: WriteProject,
    roles: readonly string[],
    partyId?: string | null,
  ) => Promise<Writer>
  /** As a route that writes records does it: the turn, the project row, and the rows with their second tries. */
  readonly write: <T>(
    at: WriteProject,
    who: Writer,
    work: Work<T>,
    wait?: Partial<ProjectWait>,
  ) => Promise<T>
  readonly close: () => Promise<void>
}

/** At least this many can write at once. */
const CONNECTIONS = 12

/** `definition`: of every project of it; the types above unless another one is given. */
export async function openWriteDatabase(
  definition: JsonObject = WRITE_DEFINITION,
): Promise<WriteDatabase> {
  const [compiled, models] =
    definition === WRITE_DEFINITION
      ? [ACCESS, MODELS]
      : [compileAccess(definition), compileRecords(definition)]
  const scratch = await createScratchDatabase()
  const owner = await scratch.owner()
  let others: readonly pg.Client[] = []
  const pool = new pg.Pool({ ...scratch.appConfig, max: CONNECTIONS, statement_timeout: 20_000 })
  const kysely = createKysely(pool)
  const run = (text: string, values: unknown[]): Promise<unknown> => owner.query(text, values)

  const newUser = async (): Promise<Writer> => {
    const [userId, token] = [randomUUID(), randomBytes(32)]
    await run(`insert into app_user (id, email, display_name) values ($1, $2, 'Test')`, [
      userId,
      `${userId}@example.test`,
    ])
    await run(
      `insert into app_session (user_id, token_hash, expires_at) values ($1, $2, now() + interval '1 day')`,
      [userId, token],
    )
    return { userId, token }
  }

  const project = async (): Promise<WriteProject> => {
    const { userId } = await newUser()
    const [accountId, projectId] = [randomUUID(), randomUUID()]
    const [versionId, us, them] = [randomUUID(), randomUUID(), randomUUID()]
    await run(`insert into account (id, name, created_by) values ($1, 'Test', $2)`, [
      ...[accountId, userId],
    ])
    await run(
      `insert into account_member (account_id, user_id, account_role, created_by) values ($1, $2, 'owner', $2)`,
      [accountId, userId],
    )
    await run(
      `insert into project (id, account_id, name, created_by) values ($1, $2, 'Test', $3)`,
      [projectId, accountId, userId],
    )
    await run(
      `insert into definition_version (id, account_id, project_id, version_no, schema_version, document,
                                       source, created_by)
       values ($1, $2, $3, 1, '1', $4, 'screen', $5)`,
      [versionId, accountId, projectId, JSON.stringify(definition), userId],
    )
    await run('update project set current_definition_id = $1 where id = $2', [versionId, projectId])
    for (const [id, key] of [
      [us, 'us'],
      [them, 'th|em'],
    ])
      await run(
        `insert into party (id, account_id, project_id, key, name, kind, created_by)
         values ($1, $2, $3, $4, $4, 'subcontractor', $5)`,
        [id, accountId, projectId, key, userId],
      )
    return { accountId, projectId, versionId, us, them }
  }

  const person: WriteDatabase['person'] = async (at, roles, partyId = at.us) => {
    const who = await newUser()
    await run(
      `insert into project_member (account_id, project_id, user_id, role_keys, party_id, created_by)
       values ($1, $2, $3, $4, $5, $3)`,
      [at.accountId, at.projectId, who.userId, [...roles], partyId],
    )
    return who
  }

  const write: WriteDatabase['write'] = async (at, { userId, token }, work, wait = {}) => {
    const request = {
      ...{ tokenHash: token, userId, projectId: at.projectId },
      ...({ mode: 'write', projectLock: 'share' } as const),
    }
    const done = await runInProjectScope(
      kysely,
      request,
      (tx, scope) => {
        const access = effectiveAccess(compiled, {
          ...{ accountOwner: false, isMember: scope.isMember, roleKeys: scope.roleKeys },
          ...{ partyId: scope.partyId, people: null },
        })
        return work(tx, recordWriter(scope, { access, models }))
      },
      { limitMs: 20_000, ...wait },
    )
    if (done === null) throw new Error('no access')
    return done.value
  }

  return {
    ...{ owner, project, person, write },
    another: async () => {
      const client = await scratch.owner()
      others = [...others, client]
      return client
    },
    close: async () => {
      await pool.end()
      for (const client of others) await client.end()
      await owner.end()
      await scratch.drop()
    },
  }
}

export const row = (type: string, values: object, id: string = randomUUID()): NewRow => ({
  ...{ type, id, values },
})

export const changed = (
  type: string,
  id: string,
  version: number,
  changes: object,
): RequestRow => ({ op: 'update', type, id, version, changes })
export const erased = (type: string, id: string, version: number): RequestRow => ({
  ...{ op: 'delete', type, id, version },
})
export const restored = (type: string, id: string): RequestRow => ({ op: 'restore', type, id })

/** A request of this person that opens these, or does something else with records. */
export const opening =
  (
    rows: readonly RequestRow[],
    { requestId = randomUUID(), person }: { requestId?: string; person?: string } = {},
  ): Work<Wrote> =>
  (tx, writer) =>
    writeRecords(tx, writer, { requestId, person: person ?? writer.userId, rows })

/** A request of this person that undoes an operation. */
export const undoing =
  (
    operationId: string | null,
    { requestId = randomUUID(), person }: { requestId?: string; person?: string } = {},
  ): Work<Undid> =>
  (tx, writer) =>
    undoOperation(tx, writer, {
      ...{ operationId: operationId ?? '', requestId, person: person ?? writer.userId },
      people: null,
    })

export type Written = Extract<Wrote, { readonly outcome: 'written' }>
export function writtenOf(created: Wrote): Written {
  if (created.outcome !== 'written') throw new Error(`not written: ${created.outcome}`)
  return created
}

/** 'code path:code', for short tables. */
export const refusalsOf = (created: Wrote): readonly string[] =>
  writtenOf(created).refused.map(({ code, fields }) =>
    [code, fields.map((e) => `${e.path}:${e.code}`).join(',')].join(' ').trim(),
  )
