// Companies an upload opens and what becomes of them when it is undone (0046, 0047, decision 0034 §4, X26): who
// may open one, what keeps one open, place by place, and that a closed one is offered to nobody and opened
// again by its name. Every value is made up (rule 9). That a record meets a party being closed is tested in
// the engine (import-parties.db.test.ts), the removal of the ring in project-purge.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { extraSession } from './helpers/accounts.ts'
import { INVALID_ARGUMENT, codeOf } from './helpers/auth.ts'
import { importPartyOpen, newImportRun } from './helpers/import-parties.ts'
import type { OpenedParty } from './helpers/import-parties.ts'
import { beginScope } from './helpers/install.ts'
import { invitationCreate } from './helpers/invitations.ts'
import { memberSet } from './helpers/people-members.ts'
import { installedFirm, memberOf, partyAdd, partyUpdate } from './helpers/people.ts'
import type { PartyArgs } from './helpers/people.ts'
import { buildRow, insertRow, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import { createScratchDatabase, teardown, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant
let token: Buffer

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
})
afterAll(() => teardown([app, owner], db))
beforeEach(async () => {
  t = await seedTenant(owner)
  token = await extraSession(owner, t.userId)
})

const open = (
  runId: string,
  asked: PartyArgs = {},
  { client = app, by = token, projectId = t.projectId } = {},
): Promise<OpenedParty> => importPartyOpen(client, by, projectId, runId, asked)

async function newRun(over: Row = {}): Promise<string> {
  const row = { ...(await buildRow(owner, 'import_run', t)), ...over }
  await insertRow(owner, 'import_run', row)
  return String(row['id'])
}

const isUndone = (runId: string): Promise<unknown> =>
  owner.query(`update import_run set status = 'undone' where id = $1`, [runId])

/** As the end of the undoing calls it, inside the scope of a route that writes records. */
async function close(runId: string, by = t.userId): Promise<number | undefined> {
  await beginScope(app, t)
  try {
    const r = await app.query<{ left: number }>(
      'select app_import_parties_close($1, $2) as "left"',
      [runId, by],
    )
    await app.query('commit')
    return r.rows[0]?.left
  } catch (error) {
    await app.query('rollback')
    throw error
  }
}

interface PartyRow {
  readonly kind: string
  readonly closed: boolean
  readonly import_run_id: string | null
}
const partyOf = async (id: string | null): Promise<PartyRow | undefined> =>
  (
    await owner.query<PartyRow>(
      `select kind, closed_at is not null as closed, import_run_id from party where id = $1`,
      [id],
    )
  ).rows[0]
const isClosed = async (id: string | null): Promise<boolean | undefined> =>
  (await partyOf(id))?.closed

const logOf = async (id: string | null): Promise<readonly unknown[]> =>
  (
    await owner.query<{ detail: unknown }>(
      `select detail from operation where source_ref = $1 order by created_at, id`,
      [`party:${String(id)}`],
    )
  ).rows.map(({ detail }) => detail)

/** A company that an upload opened and that was closed with it. */
async function closedParty(asked: PartyArgs = {}): Promise<string> {
  const run = await newRun()
  const { party_id: id } = await open(run, asked)
  await isUndone(run)
  await close(run)
  expect(await isClosed(id)).toBe(true)
  return String(id)
}

describe('app_import_party_open', () => {
  it('opens one for the upload, with its operation; asked again it is the same', async () => {
    const run = await newRun()
    const asked = { id: randomUUID(), name: ' Örnek Firma ' }
    expect(await open(run, asked)).toEqual({ outcome: 'created', party_id: asked.id })
    expect(await partyOf(asked.id)).toEqual({
      ...{ kind: 'subcontractor', closed: false, import_run_id: run },
    })
    expect(await open(run, asked)).toEqual({ outcome: 'replayed', party_id: asked.id })
    // another id for the same name, as after an answer that was lost
    expect(await open(run)).toEqual({ outcome: 'replayed', party_id: asked.id })
    const after = { name: 'Örnek Firma', kind: 'subcontractor' }
    expect(await logOf(asked.id)).toEqual([{ action: 'party_added', before: null, after }])
    const no = { party_id: null }
    expect(await open(run, { kind: 'client' })).toEqual({ ...no, outcome: 'name_taken' })
    expect(await open(await newRun())).toEqual({ ...no, outcome: 'name_taken' })
    expect(await open(await newRun(), asked)).toEqual({ ...no, outcome: 'conflict' })
  })

  it('only for an upload of their own that is being written', async () => {
    const other = await seedTenant(owner)
    const [theirs] = t.spareUserIds
    for (const run of [randomUUID(), other.importRunId ?? '', await newRun({ created_by: theirs })])
      expect(await open(run)).toEqual({ outcome: 'not_found', party_id: null })
    for (const status of ['done', 'stopped', 'undoing', 'undone'])
      expect(await open(await newRun({ status }))).toEqual({
        ...{ outcome: 'not_resumable', party_id: null },
      })
    expect(
      await codeOf(app, 'select app_import_party_open($1, $2, null, $3, $4, $5)', [
        ...[token, t.projectId, randomUUID(), 'Ad', 'client'],
      ]),
    ).toBe(INVALID_ARGUMENT)
  })

  it('not without the right to manage the companies, although the upload is their own', async () => {
    const at = await installedFirm(app)
    const viewer = await memberOf(app, owner, at, { roles: ['viewer'] })
    const lead = await memberOf(app, owner, at, { roles: ['lead'] })
    const [no, yes] = [
      await newImportRun(owner, at, viewer.id),
      await newImportRun(owner, at, lead.id),
    ]
    const { projectId } = at
    expect((await open(no, {}, { by: viewer.token, projectId })).outcome).toBe('forbidden')
    // nor into the upload of somebody else by whoever may
    expect((await open(no, {}, { by: lead.token, projectId })).outcome).toBe('not_found')
    expect((await open(yes, {}, { by: lead.token, projectId })).outcome).toBe('created')
  })

  it('two people at once for the same name: one row; and both at once for a closed one', async () => {
    for (const before of [null, await closedParty({ name: 'Kapalı' })]) {
      const name = before === null ? 'Yeni' : 'Kapalı'
      const runs = [await newRun(), await newRun()]
      const answers = await withClient(db.app, (second) =>
        Promise.all([
          open(runs[0] ?? '', { name }),
          open(runs[1] ?? '', { name }, { client: second }),
        ]),
      )
      expect(answers.map(({ outcome }) => outcome).toSorted()).toEqual(
        [before === null ? 'created' : 'reopened', 'name_taken'].toSorted(),
      )
      const { rows } = await owner.query(
        'select id from party where project_id = $1 and name = $2',
        [...[t.projectId, name]],
      )
      expect(rows).toHaveLength(1)
      if (before !== null) expect(rows).toEqual([{ id: before }])
    }
  })
})

describe('what keeps a company open when its upload is undone', () => {
  const LIVE: Row = { deleted_at: null, deleted_by: null }
  const gone = (): Row => ({ deleted_at: new Date(), deleted_by: t.userId })

  async function closes(table: string, column: string, over: Row): Promise<boolean | undefined> {
    const run = await newRun()
    const used = await open(run, { name: 'Kullanılan' })
    const spare = await open(run, { name: 'Boşta' })
    const row = { ...(await buildRow(owner, table, t)), ...over, [column]: used.party_id }
    await insertRow(owner, table, row)
    await isUndone(run)
    expect(await close(run)).toBe(0)
    // the one beside it that nothing uses is closed all the same
    expect(await isClosed(spare.party_id)).toBe(true)
    return isClosed(used.party_id)
  }

  it.each<[string, string, string, () => Row]>([
    ['the company of a live record', 'record', 'party_id', () => ({})],
    ['the second company of a live record', 'record', 'second_party_id', () => ({})],
    ['work given to it', 'record_assignment', 'party_id', () => LIVE],
    ['a step point', 'step_point', 'party_id', () => ({})],
    ['a member', 'project_member', 'party_id', () => ({})],
    ['a former member', 'project_member', 'party_id', () => ({ active: false })],
    ['an invitation', 'invitation', 'party_id', () => ({})],
    ['a kept mapping', 'import_mapping', 'party_id', () => ({})],
  ])('%s', async (_label, table, column, over) => {
    expect(await closes(table, column, over())).toBe(false)
  })

  /** Another version of the definition: the sample one, with these parts in the type of the sample record. */
  async function define(parts: Row): Promise<void> {
    const document = {
      record_types: { [String((await buildRow(owner, 'record', t))['type'])]: parts },
    }
    const last = 'select max(version_no) + 1 as next from definition_version where project_id = $1'
    const { rows } = await owner.query<{ next: number }>(last, [t.projectId])
    const row = {
      ...(await buildRow(owner, 'definition_version', t)),
      ...{ id: randomUUID(), version_no: rows[0]?.next, document: JSON.stringify(document) },
    }
    await insertRow(owner, 'definition_version', row)
    await owner.query('update project set current_definition_id = $1 where id = $2', [
      ...[row.id, t.projectId],
    ])
  }

  it('any other field of a live record that names it: plain, in a group or a table, taken away', async () => {
    const party = { type: 'party' }
    await define({
      fields: {
        firm: party,
        note: { type: 'text' },
        crew: { type: 'link', to: 'sample_type', through: { of: party } },
        lines: { type: 'table', columns: { by: party } },
      },
      field_groups: { tests: { repeat_over: 'methods', fields: { lab: party } } },
      archived_fields: { former: { field: party } },
    })
    const run = await newRun()
    const names = ['firm', 'lines', 'tests', 'former', 'row', 'link', 'note', 'row out', 'gone']
    const ids = new Map<string, string>()
    for (const name of names) ids.set(name, String((await open(run, { name })).party_id))
    const put = async (data: Row, over: Row = {}): Promise<void> => {
      const row = { ...(await buildRow(owner, 'record', t)), ...over, data: JSON.stringify(data) }
      await insertRow(owner, 'record', row)
    }
    await put({ firm: ids.get('firm'), former: ids.get('former') })
    await put({ lines: [{ by: ids.get('lines') }], tests: { one: { lab: ids.get('tests') } } })
    // a text that happens to be an id is none, and a deleted record does not count
    await put({ note: ids.get('note') })
    // as the writer stores them: the rows of a table and what a link carries stand beside the record
    const rows = async (table: string, over: Row): Promise<unknown> =>
      insertRow(owner, table, { ...(await buildRow(owner, table, t)), ...over })
    await rows('record_row', { field: 'lines', data: { by: ids.get('row') } })
    await rows('record_row', { field: 'lines', data: { by: ids.get('row out') }, ...gone() })
    await rows('record_link', { field: 'crew', through: { of: ids.get('link') } })
    await put({ firm: ids.get('gone') }, gone())
    await isUndone(run)
    expect(await close(run)).toBe(0)
    const stay = []
    for (const [name, id] of ids) if (!(await isClosed(id))) stay.push(name)
    expect(stay).toEqual(['firm', 'lines', 'tests', 'former', 'row', 'link'])
  })

  it.each<[string, string, () => Row]>([
    ['a deleted record', 'record', gone],
    ['work that has ended', 'record_assignment', gone],
    ['a deleted mapping', 'import_mapping', gone],
  ])('not %s', async (_label, table, over) => {
    expect(await closes(table, 'party_id', over())).toBe(true)
  })

  it('closes only what the upload opened, with an operation; again it writes nothing', async () => {
    const run = await newRun()
    const byHand = randomUUID()
    expect(await partyAdd(app, token, t.projectId, { id: byHand, name: 'Elle' })).toBe('created')
    const another = await open(await newRun(), { name: 'Öteki yükleme' })
    const mine = await open(run)
    await isUndone(run)
    await close(run)
    await close(run)
    expect([await isClosed(byHand), await isClosed(another.party_id)]).toEqual([false, false])
    expect((await logOf(mine.party_id)).slice(1)).toEqual([
      {
        action: 'party_closed',
        before: { name: 'Örnek Firma', kind: 'subcontractor' },
        after: null,
      },
    ])
  })

  it('leaves them open for who may not manage companies, and says how many', async () => {
    const run = await newRun()
    const used = await open(run, { name: 'Kullanılan' })
    const spare = await open(run, { name: 'Boşta' })
    await insertRow(owner, 'record', {
      ...(await buildRow(owner, 'record', t)),
      party_id: used.party_id,
    })
    await isUndone(run)
    expect(await close(run, t.spareUserIds[0])).toBe(1)
    expect([await isClosed(used.party_id), await isClosed(spare.party_id)]).toEqual([false, false])
  })

  it('only of an upload that is undone, of this project, and inside a scope', async () => {
    const other = await seedTenant(owner)
    const theirs = other.importRunId ?? ''
    await owner.query(`update import_run set status = 'undone' where id = $1`, [theirs])
    for (const run of [await newRun(), theirs, randomUUID()])
      await expect(close(run)).rejects.toMatchObject({ code: INVALID_ARGUMENT })
    const outside = [
      ['select app_import_parties_close($1, $2)', [randomUUID(), t.userId]],
      ['select app_parties_hold($1)', [[randomUUID()]]],
      [`select app_parties_reopen($1, '{}', $2)`, [randomUUID(), t.userId]],
    ] as const
    for (const [sql, values] of outside) expect(await codeOf(app, sql, [...values])).toBe('QK018')
  })

  it('does not wait for somebody who writes for the company, nor they for it', async () => {
    const run = await newRun()
    const { party_id: id } = await open(run)
    await isUndone(run)
    await withClient(db.app, async (writer) => {
      await beginScope(writer, t)
      await writer.query('select app_parties_hold($1)', [[id]])
      await expect(close(run)).rejects.toMatchObject({ code: '55P03' })
      await writer.query('commit')
      await beginScope(app, t)
      await app.query('select app_import_parties_close($1, $2)', [run, t.userId])
      await beginScope(writer, t)
      expect(await codeOf(writer, 'select app_parties_hold($1)', [[id]])).toBe('55P03')
      await writer.query('rollback')
      await app.query('commit')
    })
    expect(await isClosed(id)).toBe(true)
  })
})

/** What the writer leaves in its transaction when an operation has done this to a record; asked as the application. */
interface Brought {
  readonly kind?: string
  readonly change?: Row
  readonly record?: Row
  /** Who asks; the operation is of the person of the project. */
  readonly by?: string
  /** The history is of an earlier transaction. */
  readonly isOld?: boolean
}
describe('app_parties_reopen', () => {
  const BACK: Row = { path: '@deleted', old_value: 'true', new_value: 'false' }

  async function bring(id: string, asked: Brought = {}): Promise<boolean | undefined> {
    const { kind = 'edit', change = BACK, record = {}, by = t.userId, isOld = false } = asked
    const operation: Row = {
      ...(await buildRow(owner, 'operation', t)),
      kind,
      reverts_operation_id: kind === 'revert' ? t.operationId : null,
    }
    const row: Row = { ...(await buildRow(owner, 'record', t)), party_id: id, ...record }
    const history = {
      ...(await buildRow(owner, 'record_change', t)),
      ...{ operation_id: operation['id'], record_id: row['id'], ...change },
      ...(isOld ? { created_at: new Date(Date.now() - 1000) } : {}),
    }
    await owner.query('begin')
    try {
      await insertRow(owner, 'operation', operation)
      await insertRow(owner, 'record', row)
      await insertRow(owner, 'record_change', history)
      await owner.query(
        `select set_config('app.account_id', $1, true), set_config('app.project_id', $2, true)`,
        [t.accountId, t.projectId],
      )
      await owner.query('select app_parties_reopen($1, $2, $3)', [
        ...[operation['id'], [row['id']], by],
      ])
      await owner.query('commit')
    } catch (error) {
      await owner.query('rollback')
      throw error
    }
    return isClosed(id)
  }

  it('opens the company of a record that came back, and it is in its history', async () => {
    const [id, other] = [await closedParty(), await closedParty({ name: 'Başka' })]
    expect(await bring(id)).toBe(false)
    expect(await partyOf(id)).toMatchObject({ kind: 'subcontractor', import_run_id: null })
    const same = { name: 'Örnek Firma', kind: 'subcontractor' }
    expect((await logOf(id)).at(-1)).toEqual({
      ...{ action: 'party_reopened', before: same, after: same },
    })
    expect(await isClosed(other)).toBe(true)
    // once is enough
    const before = await logOf(id)
    await bring(id)
    expect(await logOf(id)).toEqual(before)
  })

  it('opens it for a value that an undoing brought back', async () => {
    const change = { path: 'sample_field' }
    expect(await bring(await closedParty(), { kind: 'revert', change })).toBe(false)
  })

  it.each<[string, () => Brought]>([
    ['an edit that brought nothing back', () => ({ change: { path: 'sample_field' } })],
    [
      'a record that was thrown away',
      () => ({ change: { ...BACK, old_value: 'false', new_value: 'true' } }),
    ],
    [
      'one that is in the bin',
      () => ({ record: { deleted_at: new Date(), deleted_by: t.userId } }),
    ],
    ['one that names another company', () => ({ record: { party_id: t.partyId } })],
    ['what was done in another transaction', () => ({ isOld: true })],
  ])('not for %s', async (_label, asked) => {
    expect(await bring(await closedParty(), asked())).toBe(true)
  })

  it('not for the operation of somebody else or of another project', async () => {
    const id = await closedParty()
    await expect(bring(id, { by: String(t.spareUserIds[0]) })).rejects.toMatchObject({
      code: INVALID_ARGUMENT,
    })
    const other = await seedTenant(owner)
    await beginScope(app, t)
    expect(
      await codeOf(app, `select app_parties_reopen($1, '{}', $2)`, [
        ...[other.operationId, other.userId],
      ]),
    ).toBe(INVALID_ARGUMENT)
    await app.query('rollback')
    expect(await isClosed(id)).toBe(true)
  })
})

describe('a closed company', () => {
  it('is opened again by the next upload: the same row, now of that one, with the kind it is given', async () => {
    const id = await closedParty()
    const run = await newRun()
    expect(await open(run, { kind: 'third_party' })).toEqual({ outcome: 'reopened', party_id: id })
    expect(await partyOf(id)).toEqual({ kind: 'third_party', closed: false, import_run_id: run })
    expect((await logOf(id)).at(-1)).toEqual({
      action: 'party_reopened',
      before: { name: 'Örnek Firma', kind: 'subcontractor' },
      after: { name: 'Örnek Firma', kind: 'third_party' },
    })
    expect(await open(run, { kind: 'third_party' })).toEqual({ outcome: 'replayed', party_id: id })
    await isUndone(run)
    await close(run)
    expect(await isClosed(id)).toBe(true)
  })

  it('is opened again on the page of the companies, and then stays when an upload is undone', async () => {
    const id = await closedParty()
    expect(await partyAdd(app, token, t.projectId, { name: 'Örnek Firma' })).toBe('reopened')
    expect(await partyOf(id)).toMatchObject({ closed: false, import_run_id: null })
    expect(await partyAdd(app, token, t.projectId, { name: 'Örnek Firma' })).toBe('name_taken')
  })

  it('keeps its kind when a record from the bin names it again', async () => {
    const id = await closedParty()
    await insertRow(owner, 'record', { ...(await buildRow(owner, 'record', t)), party_id: id })
    const asked = { name: 'Örnek Firma', kind: 'client' }
    expect(await partyAdd(app, token, t.projectId, asked)).toBe('party_in_use')
    expect(await isClosed(id)).toBe(true)
    expect(await partyAdd(app, token, t.projectId, { ...asked, kind: 'subcontractor' })).toBe(
      'reopened',
    )
  })

  it('does not count for the limit of 200', async () => {
    await closedParty()
    await owner.query(
      `insert into party (account_id, project_id, key, name, kind, created_by)
       select $1, $2, 'k' || g, 'Dolgu ' || g, 'client', $3
         from generate_series((select count(*)::int from party
                                where project_id = $2 and closed_at is null) + 1, 199) g`,
      [t.accountId, t.projectId, t.userId],
    )
    expect(await partyAdd(app, token, t.projectId, { name: 'Son yer' })).toBe('created')
    expect(await partyAdd(app, token, t.projectId, { name: 'Örnek Firma' })).toBe('limit_reached')
  })

  it('is not changed, and nobody is invited or made a member for it', async () => {
    const at = await installedFirm(app)
    const id = randomUUID()
    await partyAdd(app, at.boss.token, at.projectId, { id, name: 'Kapalı' })
    await owner.query('update party set closed_at = now() where id = $1', [id])
    const { token: by } = at.boss
    expect(await partyUpdate(app, by, at.projectId, { id, name: 'Yeni Ad' })).toBe('not_found')
    const invited = await invitationCreate(app, by, at.projectId, {
      roles: ['viewer'],
      partyId: id,
    })
    expect(invited.outcome).toBe('party_unknown')
    const member = await memberOf(app, owner, at, { roles: ['viewer'] })
    const { rows } = await owner.query<{ id: string }>(
      'select id from project_member where user_id = $1',
      [member.id],
    )
    expect(await memberSet(app, by, at.projectId, rows[0]?.id ?? '', ['viewer'], id)).toBe(
      'party_unknown',
    )
  })
})
