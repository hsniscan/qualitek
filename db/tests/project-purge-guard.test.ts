// Nobody deletes a row of an ordinary project (decision 0026 §4.1, part S-4c; CLAUDE.md, rule 4). The
// database refuses it, whoever asks: the owner of the tables is asked here, in every project table of
// the catalog. Only a demo project that was deleted can lose its rows, once its purge began.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEMO_SAMPLE } from './helpers/accounts.ts'
import { listProjectTables, listTables } from './helpers/catalog.ts'
import {
  PURGE_RULE,
  STEP,
  fullProject,
  markDeleted,
  purgeProblems,
  rowsOf,
} from './helpers/purge.ts'
import { buildRow, insertRow } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'
import { PG, attempt, createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tables: readonly string[]
/** The projects no row may go from. */
let kept: Readonly<Record<string, Tenant>>
let removed: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tables = await listProjectTables(owner)
  kept = {
    ordinary: await fullProject(owner),
    'deleted ordinary': await fullProject(owner, { deleted: true }),
    'live demo': await fullProject(owner, { demo: true }),
    'deleted demo before its purge': await fullProject(owner, { demo: true, deleted: true }),
  }
  removed = await fullProject(owner, { demo: true, deleted: true })
  await owner.query('update project set purge_started_at = now() where id = $1', [
    removed.projectId,
  ])
})

afterAll(() => teardown([app, owner], db))

type Mode = 'origin' | 'replica'

/** In a transaction that is rolled back. 'replica' switches off every foreign key: the guard is alone. */
async function tried<T>(mode: Mode, body: () => Promise<T>): Promise<T> {
  await owner.query('begin')
  try {
    await owner.query(`set local session_replication_role = ${mode}`)
    return await body()
  } finally {
    await owner.query('rollback')
  }
}

const REFUSED = { ok: false, code: PG.appendOnly }
const everyKept = async (): Promise<unknown> => {
  const rows: unknown[] = []
  for (const t of Object.values(kept)) rows.push(await rowsOf(owner, t.projectId))
  return rows
}

describe('every project table', () => {
  it('has the guards, a place in the step, and rows in every project here', async () => {
    expect(await purgeProblems(owner)).toEqual([])
    expect(tables.length).toBeGreaterThanOrEqual(17)
    for (const t of [...Object.values(kept), removed]) {
      const rows = await rowsOf(owner, t.projectId)
      expect(Object.entries(rows).filter(([, r]) => r.length === 0)).toEqual([])
    }
  })

  it.each(['origin', 'replica'] as const)(
    'not one row of a project that is not being purged is deleted (%s)',
    async (mode) => {
      const before = await everyKept()
      const asked: string[] = []
      for (const [name, t] of Object.entries(kept)) {
        for (const table of tables) {
          const id = t.rows[table]
          const outcomes = await tried(mode, async () => [
            await attempt(owner, `delete from ${table} where id = $1`, [id]),
            await attempt(owner, `delete from ${table} where project_id = $1`, [t.projectId]),
          ])
          for (const outcome of outcomes) {
            asked.push(table)
            expect(outcome.ok, `${name}, ${table}`).toBe(false)
            // Beside the guard only a foreign key may have said no.
            expect(
              mode === 'replica' ? [PG.appendOnly] : [PG.appendOnly, PG.foreignKeyViolation],
              `${name}, ${table}`,
            ).toContain(outcome.code)
          }
        }
        const project = await tried(mode, () =>
          attempt(owner, 'delete from project where id = $1', [t.projectId]),
        )
        expect(project.ok, name).toBe(false)
        if (mode === 'replica') expect(project).toMatchObject(REFUSED)
      }
      expect(asked).toHaveLength(tables.length * 2 * Object.keys(kept).length)
      expect(await everyKept()).toEqual(before)
    },
  )

  it('one such row among those of a project being purged refuses the whole statement', async () => {
    const ordinary = kept['ordinary'] as Tenant
    for (const table of tables) {
      const outcomes = await tried('replica', async () => [
        await attempt(owner, `delete from ${table} where id = any ($1)`, [
          [removed.rows[table], ordinary.rows[table]],
        ]),
        // The rows of the project being purged alone: allowed, so the refusal was about the other.
        await attempt(owner, `delete from ${table} where id = any ($1)`, [[removed.rows[table]]]),
      ])
      expect(outcomes[0], table).toMatchObject(REFUSED)
      expect(outcomes[1], table).toMatchObject({ ok: true, rowCount: 1 })
    }
    const both = await tried('replica', () =>
      attempt(owner, 'delete from project where id = any ($1)', [
        [removed.projectId, ordinary.projectId],
      ]),
    )
    expect(both).toMatchObject(REFUSED)
  })

  it('a row whose project is not there is not deleted either', async () => {
    for (const table of tables) {
      const outcome = await tried('replica', async () => {
        const row = await buildRow(owner, table, { ...removed, projectId: randomUUID() })
        await owner.query(`alter table ${table} disable trigger user`)
        await insertRow(owner, table, row)
        await owner.query(`alter table ${table} enable always trigger project_rows_delete_guard`)
        return attempt(owner, `delete from ${table} where id = $1`, [row['id']])
      })
      expect(outcome, table).toMatchObject(REFUSED)
    }
  })

  it.each(['origin', 'replica'] as const)(
    'none is truncated, alone or in a cascade (%s)',
    async (mode) => {
      for (const table of [...tables, 'project']) {
        const [alone, cascade] = await tried(mode, async () => [
          await attempt(owner, `truncate ${table}`),
          await attempt(owner, `truncate ${table} cascade`),
        ])
        expect(alone.ok, table).toBe(false)
        expect(cascade, table).toMatchObject(REFUSED)
      }
      // On the way to the projects these meet the last owner of an account first (0011).
      for (const table of ['account', 'app_user']) {
        const outcome = await tried(mode, () => attempt(owner, `truncate ${table} cascade`))
        expect([PG.appendOnly, PG.lastOwner], table).toContain(outcome.code)
      }
    },
  )

  it('a change is never updated, in a project being purged either', async () => {
    for (const t of [...Object.values(kept), removed]) {
      const outcome = await tried('replica', () =>
        attempt(owner, `update record_change set path = 'other' where project_id = $1`, [
          t.projectId,
        ]),
      )
      expect(outcome).toMatchObject(REFUSED)
      expect(outcome.message).toMatch(/append-only: UPDATE/)
    }
  })
})

describe('a table somebody forgot', () => {
  const problemsAfter = (sql: string): Promise<readonly string[]> =>
    tried('origin', async () => {
      await owner.query(sql)
      return purgeProblems(owner)
    })
  const MADE = `create table made_up (
    id uuid primary key, account_id uuid not null, project_id uuid not null, created_at timestamptz,
    created_by uuid, note text, before_id uuid references made_up (id),
    foreign key (project_id, account_id) references project (id, account_id));`

  it('without its isolation: no guards, no place in the step, and it points at itself', async () => {
    expect(await problemsAfter(MADE)).toEqual([
      'made_up: no guard on delete',
      'made_up: no guard on truncate',
      'made_up: not once in the step',
      'made_up: points at itself through before_id',
    ])
  })

  it('the isolation of a later migration brings the guards; the step has to be written', async () => {
    expect(await problemsAfter(`${MADE} select qualitek_project_isolation('made_up')`)).toEqual([
      'made_up: not once in the step',
      'made_up: points at itself through before_id',
    ])
  })

  it('a guard that is gone, switched off or only for ordinary sessions is noticed', async () => {
    for (const table of [...tables, 'project']) {
      const guard = table === 'project' ? 'project_delete_guard' : 'project_rows_delete_guard'
      for (const change of ['disable trigger', 'enable trigger', 'enable replica trigger']) {
        expect(await problemsAfter(`alter table ${table} ${change} ${guard}`)).toEqual([
          `${table}: no guard on delete`,
        ])
      }
      expect(await problemsAfter(`drop trigger project_rows_truncate_guard on ${table}`)).toEqual([
        `${table}: no guard on truncate`,
      ])
    }
  })

  it('one that is new between two tables of the step has to come before both', async () => {
    const sql = `alter table party add column made_up_id uuid references record (id)`
    expect(await problemsAfter(sql)).toEqual(['party: after record'])
  })
})

describe('the purge of a project', () => {
  const set = (what: string, id: string): Promise<Outcome> =>
    attempt(owner, `update project set ${what} where id = $1`, [id])
  const START = 'purge_started_at = now()'

  it.each(['origin', 'replica'] as const)(
    'begins in a deleted demo project only, once, at that moment (%s)',
    async (mode) => {
      const id = (name: string): string => (kept[name] as Tenant).projectId
      const demo = id('deleted demo before its purge')
      await tried(mode, async () => {
        expect(await set(START, id('ordinary'))).toMatchObject({ code: PURGE_RULE })
        expect(await set(START, id('live demo'))).toMatchObject({ code: PURGE_RULE })
        expect(await set(START, id('deleted ordinary'))).toMatchObject({ code: PG.checkViolation })
        const atOnce = `deleted_at = now(), ${START}`
        expect(await set(atOnce, id('ordinary'))).toMatchObject({ code: PURGE_RULE })
        expect(await set(atOnce, id('live demo'))).toMatchObject({ code: PURGE_RULE })
        const marked = `demo_sample = '${DEMO_SAMPLE}', ${START}`
        expect(await set(marked, id('deleted ordinary'))).toMatchObject({
          ok: false,
          code: 'QK021',
        })
        for (const time of [
          `now() - interval '1 second'`,
          `now() + interval '1 day'`,
          `'infinity'`,
        ])
          expect(await set(`purge_started_at = ${time}`, demo)).toMatchObject({ code: PURGE_RULE })
        expect(await set(START, demo)).toMatchObject({ ok: true, rowCount: 1 })
      })
      await tried(mode, async () => {
        for (const time of ['null', 'now()', `purge_started_at + interval '1 second'`])
          expect(await set(`purge_started_at = ${time}`, removed.projectId), time).toMatchObject({
            code: PURGE_RULE,
          })
        expect(await set('current_definition_id = null', removed.projectId)).toMatchObject({
          ok: true,
        })
      })
    },
  )

  it('is not written with a new row, whatever the row says', async () => {
    const { accountId, userId } = kept['ordinary'] as Tenant
    for (const over of [{}, { demo_sample: DEMO_SAMPLE, deleted_at: new Date() }]) {
      const row = { id: randomUUID(), account_id: accountId, name: 'Uydurma', created_by: userId }
      await tried('replica', async () => {
        await expect(
          insertRow(owner, 'project', { ...row, ...over, purge_started_at: new Date() }),
        ).rejects.toMatchObject({ code: PURGE_RULE })
      })
    }
  })

  it('the deletion of a demo project is not changed or taken back; an ordinary one is', async () => {
    const demo = kept['deleted demo before its purge'] as Tenant
    const ordinary = kept['deleted ordinary'] as Tenant
    const { rows } = await owner.query<{ id: string }>(
      'select id from app_user where id <> $1 limit 1',
      [demo.userId],
    )
    const other = `deleted_by = '${rows[0]?.id ?? ''}'`
    await tried('origin', async () => {
      for (const change of [
        'deleted_at = null, deleted_by = null',
        `deleted_at = 'infinity'`,
        other,
      ]) {
        expect(await set(change, demo.projectId), change).toMatchObject({ code: PURGE_RULE })
        expect(await set(change, removed.projectId), change).toMatchObject({ code: PURGE_RULE })
      }
      expect(await set('deleted_at = null, deleted_by = null', ordinary.projectId)).toMatchObject({
        ok: true,
      })
    })
    await tried('origin', async () => {
      await markDeleted(owner, (kept['live demo'] as Tenant).projectId)
    })
  })
})

describe('the application role', () => {
  it('may delete from no table and write no part of the purge', async () => {
    const r = await owner.query<{ name: string }>(
      `select t.name from unnest($1::text[]) as t (name), unnest(array[$2, 'qualitek_app_access', 'public']) as r (role)
        where has_table_privilege(r.role, t.name, 'DELETE') or has_table_privilege(r.role, t.name, 'TRUNCATE')
           or has_table_privilege(r.role, t.name, 'TRIGGER')`,
      [await listTables(owner), db.settings.app.user],
    )
    expect(r.rows).toEqual([])
    const column = await owner.query<{ may: boolean }>(
      `select has_column_privilege($1, 'project', 'purge_started_at', 'INSERT, UPDATE') as may`,
      [db.settings.app.user],
    )
    expect(column.rows).toEqual([{ may: false }])
    await app.query('begin')
    try {
      for (const table of [...tables, 'project']) {
        for (const sql of [`delete from ${table}`, `truncate ${table}`])
          expect(await attempt(app, sql), sql).toMatchObject({ code: PG.insufficientPrivilege })
      }
    } finally {
      await app.query('rollback')
    }
  })

  it('runs one function that deletes rows of a project; it takes no argument', async () => {
    const r = await owner.query<{ name: string; args: number; definer: boolean; config: string[] }>(
      `select proname::text as name, pronargs::int as args, prosecdef as definer, proconfig as config
         from pg_proc where pronamespace = 'public'::regnamespace and proname <> all ($2)
          and prosrc ~* '\\mdelete\\s+from\\M' and prosrc ~* any ($1)`,
      [[...tables, 'project'].map((t) => `delete\\s+from\\s+(only\\s+)?(public\\.)?${t}\\M`), []],
    )
    expect(r.rows).toEqual([{ name: STEP, args: 0, definer: true, config: ['search_path=""'] }])
    const named = await owner.query<{ n: number }>(
      `select count(*)::int as n from pg_proc where proname = $1`,
      [STEP],
    )
    expect(named.rows).toEqual([{ n: 1 }])
  })
})
