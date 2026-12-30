// What 0019_step_decisions.sql promises whatever the flow (decision 0014 §16): the trigger
// functions, triggers and indexes in the catalog, that temporary objects of the caller change no
// result, and what becomes of rows written before it.
import { randomUUID } from 'node:crypto'
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DEFAULT_MIGRATIONS_DIR, migrate } from '../src/migrator.ts'
import {
  PG,
  attempt,
  createEmptyScratchDatabase,
  createScratchDatabase,
  inSession,
  teardown,
  withClient,
} from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { routineProblems } from './helpers/exposure.ts'
import { buildRow, insertRow, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import {
  SUBMITTED_AT,
  approvePoint,
  approveStep,
  closePoint,
  decide,
  freshStep,
  newRecord,
  newSides,
  revoke,
} from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  t = await seedTenant(owner)
})

afterAll(() => teardown([app, owner], db))

const done = { ok: true, rowCount: 1 }
const twoParties = { ok: false, code: PG.twoParties }

describe('catalog', () => {
  it('the trigger functions: not SECURITY DEFINER, search_path empty, closed to everyone', async () => {
    const r = await owner.query(
      `select proname as name, prosecdef as definer, proconfig as config,
              has_function_privilege($1, oid, 'EXECUTE') as app,
              has_function_privilege('public', oid, 'EXECUTE') as pub
         from pg_proc where pronamespace = 'public'::regnamespace and proname like 'step\\_%'
        order by proname`,
      [db.settings.app.user],
    )
    const closed = { definer: false, config: ['search_path=""'], app: false, pub: false }
    expect(r.rows).toEqual([
      { name: 'step_approval_one_party', ...closed },
      { name: 'step_decided_party_kind', ...closed },
      { name: 'step_point_live_attempt', ...closed },
    ])
    expect(await routineProblems(owner, db.settings.app.user)).toEqual([])
  })

  it('the triggers, in the order they run: by name, the kind first, the rule after the freeze', async () => {
    const r = await owner.query<{ def: string; enabled: string }>(
      `select pg_get_triggerdef(oid) as def, tgenabled as enabled from pg_trigger
        where tgrelid in ('step_instance'::regclass, 'step_point'::regclass) and not tgisinternal
        order by tgrelid::regclass::text, tgname collate "C"`,
    )
    const trigger = (table: string, name: string, on: string, call: string): object => ({
      def: `CREATE TRIGGER ${name} BEFORE ${on} ON public.${table} FOR EACH ROW EXECUTE FUNCTION ${call}`,
      enabled: 'A',
    })
    const written = 'INSERT OR UPDATE'
    // Those of every project table (0038).
    const guards = (table: string): readonly object[] => [
      {
        def: `CREATE TRIGGER project_rows_delete_guard AFTER DELETE ON public.${table} REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION project_rows_delete_guard()`,
        enabled: 'A',
      },
      {
        def: `CREATE TRIGGER project_rows_truncate_guard BEFORE TRUNCATE ON public.${table} FOR EACH STATEMENT EXECUTE FUNCTION project_rows_truncate_guard()`,
        enabled: 'A',
      },
    ]
    expect(r.rows).toEqual([
      ...guards('step_instance'),
      trigger(
        'step_instance',
        'step_instance_decided_party_kind',
        written,
        'step_decided_party_kind()',
      ),
      trigger(
        'step_instance',
        'step_instance_frozen_when_decided',
        'UPDATE',
        `qualitek_frozen_once_set('decided_at')`,
      ),
      trigger('step_instance', 'step_instance_one_party', written, 'step_approval_one_party()'),
      trigger(
        'step_instance',
        'step_instance_submitted_at_once',
        'UPDATE',
        `qualitek_write_once('submitted_at')`,
      ),
      ...guards('step_point'),
      trigger(
        'step_point',
        'step_point_frozen_when_closed',
        'UPDATE',
        `qualitek_frozen_once_set('acted_at')`,
      ),
      trigger('step_point', 'step_point_live_attempt', written, 'step_point_live_attempt()'),
      trigger(
        'step_point',
        'step_point_once_attended',
        'UPDATE',
        `qualitek_write_once('attended_by', 'attended_at')`,
      ),
      trigger('step_point', 'step_point_one_party', written, 'step_approval_one_party()'),
    ])
  })

  it('the indexes the rule starts from, and the one that keeps an approval to one transition', async () => {
    // By definition, not by plan: a skip scan of an index that starts elsewhere reads far more.
    const r = await owner.query<{ def: string }>(
      `select indexdef as def from pg_indexes where indexname = any($1::text[]) order by indexname`,
      [
        [
          'state_history_one_per_approval',
          'step_instance_record_idx',
          'step_point_step_instance_idx',
        ],
      ],
    )
    expect(r.rows.map((row) => row.def)).toEqual([
      'CREATE UNIQUE INDEX state_history_one_per_approval ON public.state_history USING btree ' +
        '(step_instance_id) WHERE (step_instance_id IS NOT NULL)',
      'CREATE INDEX step_instance_record_idx ON public.step_instance USING btree ' +
        '(record_id, workflow, step, attempt_no)',
      'CREATE INDEX step_point_step_instance_idx ON public.step_point USING btree ' +
        '(step_instance_id)',
    ])
  })
})

it("the caller's temporary tables and types change no result", async () => {
  const sides = await newSides(owner, t)
  const y = await newUser(owner)
  await withClient(db.app, async (hijacker) => {
    await hijacker.query(
      `create temp table party as select '${sides.client}'::uuid as id,
         '${t.projectId}'::uuid as project_id, 'main_contractor'::text as kind;
       create temp table record (id uuid, project_id uuid);
       create temp table step_point (id uuid, project_id uuid)`,
    )
    // Not `text`: qualitek_write_once (0001, a legacy routine) then refuses every update.
    for (const type of ['uuid', 'bool']) {
      await hijacker.query(`create temp table ${type} (x int)`)
    }
    await inSession(hijacker, { accountId: t.accountId, projectId: t.projectId }, async () => {
      const step: Row = {
        ...(await buildRow(hijacker, 'step_instance', t)),
        step: freshStep(),
        status: 'submitted',
        submitted_at: SUBMITTED_AT,
      }
      const other = { ...step, id: randomUUID(), step: freshStep() }
      for (const row of [step, other]) await insertRow(hijacker, 'step_instance', row)
      const approve = (row: Row, party: string | null): Promise<Outcome> =>
        attempt(hijacker, `update step_instance set ${decide('approved')} where id = $1`, [
          row['id'],
          y,
          party,
        ])
      expect(await approve(step, sides.client)).toMatchObject(done)
      const r = await hijacker.query(
        'select decided_party_kind as kind from step_instance where id = $1',
        [step['id']],
      )
      expect(r.rows).toEqual([{ kind: 'client' }])
      expect(await approve(other, null)).toMatchObject(twoParties)
    })
  })
})

describe('a database that already has decisions', () => {
  const NAME = '0019_step_decisions.sql'
  let old: ScratchDatabase
  let o: pg.Client
  let at: Tenant
  let client: string
  let y: string
  /** The rows written before the migration, by what they are. */
  let rows: Readonly<Record<string, Row>>

  /** Every row of the table as the migration left or found it, without the columns it adds. */
  const snapshot = async (table: string, added: readonly string[]): Promise<unknown> => {
    const r = await o.query(
      `select to_jsonb(x) - $1::text[] as row from ${table} as x order by id`,
      [added],
    )
    return r.rows
  }
  const ADDED = {
    step_instance: ['decided_role_keys', 'decided_party_id', 'decided_party_kind'],
    state_history: ['step_instance_id', 'step_instance_status'],
  }
  let before: Readonly<Record<string, unknown>>

  beforeAll(async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qualitek-migrations-'))
    old = await createEmptyScratchDatabase()
    try {
      const names = (await readdir(DEFAULT_MIGRATIONS_DIR)).filter((n) => /^\d{4}_.*\.sql$/.test(n))
      expect(names).toContain(NAME)
      for (const name of names.filter((n) => n < NAME)) {
        await copyFile(join(DEFAULT_MIGRATIONS_DIR, name), join(dir, name))
      }
      const run = (): ReturnType<typeof migrate> =>
        migrate({ owner: old.ownerConfig, app: old.settings.app, migrationsDir: dir })
      await run()
      o = await old.owner()
      at = await seedTenant(o)
      client = (await newSides(o, at)).client
      y = await newUser(o)
      rows = await writeOldRows()
      before = {
        step_instance: await snapshot('step_instance', ADDED.step_instance),
        state_history: await snapshot('state_history', ADDED.state_history),
      }
      await copyFile(join(DEFAULT_MIGRATIONS_DIR, NAME), join(dir, NAME))
      await run()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  afterAll(() => teardown([o], old))

  async function writeOldRows(): Promise<Readonly<Record<string, Row>>> {
    const written: Record<string, Row> = {}
    const add = async (name: string, table: string, over: Row): Promise<Row> => {
      const row = { ...(await buildRow(o, table, at)), ...over }
      await insertRow(o, table, row)
      written[name] = row
      return row
    }
    const decided = { submitted_at: SUBMITTED_AT, decided_by: y, decided_at: new Date() }
    const step = (over: Row): Row => ({ step: freshStep(), ...over })
    await add('approved', 'step_instance', step({ ...decided, status: 'approved' }))
    await add('rejected', 'step_instance', step({ ...decided, status: 'rejected' }))
    await add(
      'submitted',
      'step_instance',
      step({ status: 'submitted', submitted_at: SUBMITTED_AT }),
    )
    // The points stand on another record than the decisions above.
    const record = await newRecord(o, at)
    const host = await add(
      'host',
      'step_instance',
      step({ record_id: record, status: 'submitted', submitted_at: SUBMITTED_AT }),
    )
    const point = { step_instance_id: host['id'], party_id: client }
    const acted = { acted_by: y, acted_at: new Date() }
    await add('point approved', 'step_point', { ...point, ...acted, status: 'approved' })
    await add('point attended', 'step_point', { ...point, ...acted, status: 'attended' })
    await add('point nobody', 'step_point', { ...point, status: 'attended' })
    await add('point invited', 'step_point', point)
    return written
  }

  const id = (name: string): unknown => rows[name]?.['id']
  const within = <T>(body: () => Promise<T>): Promise<T> =>
    inSession(o, { accountId: at.accountId, projectId: at.projectId }, body)

  it('keeps every decision and transition as it was; the new columns say nothing', async () => {
    expect({
      step_instance: await snapshot('step_instance', ADDED.step_instance),
      state_history: await snapshot('state_history', ADDED.state_history),
    }).toEqual(before)
    const r = await o.query(
      `select count(*)::int as n from step_instance
        where decided_role_keys is not null or decided_party_id is not null
           or decided_party_kind is not null`,
    )
    expect(r.rows).toEqual([{ n: 0 }])
  })

  it('who attended a point moves to its own columns; closed and open points stay', async () => {
    const r = await o.query<Row>(
      `select id, status, acted_by, attended_by, attended_at is not null as at, acted_role_keys
         from step_point where id = any($1::uuid[])`,
      [['point approved', 'point attended', 'point nobody', 'point invited'].map(id)],
    )
    const of = (name: string): Row | undefined => r.rows.find((row) => row['id'] === id(name))
    const none = { acted_by: null, attended_by: null, at: false, acted_role_keys: null }
    expect(of('point approved')).toMatchObject({ ...none, status: 'approved', acted_by: y })
    expect(of('point attended')).toMatchObject({ ...none, attended_by: y, at: true })
    expect(of('point nobody')).toMatchObject({ ...none, status: 'attended' })
    expect(of('point invited')).toMatchObject({ ...none, status: 'invited' })
  })

  it('open rows go on under the new rules', async () => {
    await within(async () => {
      const decideOld = (assignments: string): Promise<Outcome> =>
        attempt(o, `update step_instance set ${assignments} where id = $1`, [
          id('submitted'),
          at.userId,
          null,
        ])
      expect(
        await decideOld(decide('approved').replace(/decided_role_keys = '[^']*',/, '')),
      ).toMatchObject({ ok: false, code: PG.checkViolation })
      expect(await decideOld(decide('approved'))).toMatchObject(done)
      for (const name of ['point attended', 'point nobody', 'point invited']) {
        const sql = `update step_point set ${closePoint('approved')} where id = $1`
        expect(await attempt(o, sql, [id(name), y]), name).toMatchObject(done)
      }
    })
  })

  it('an old approval says for whom nobody knows: its person approves nothing more on the record until it is revoked', async () => {
    await within(async () => {
      for (const party of [client, null]) {
        expect(await approveStep(o, at, { by: y, party })).toMatchObject(twoParties)
      }
      // Another person and another record are free.
      expect(await approveStep(o, at, { by: at.userId, party: null })).toMatchObject(done)
      expect(
        await approveStep(o, at, { by: y, party: client, record: at.otherRecordId }),
      ).toMatchObject(done)
      expect(await revoke(o, at, rows['approved'] ?? {}, y)).toMatchObject(done)
      expect(await approveStep(o, at, { by: y, party: client })).toMatchObject(done)
    })
  })

  it('an old point approval counts for its party, and stays frozen', async () => {
    const record = String(rows['host']?.['record_id'])
    await within(async () => {
      expect(await approveStep(o, at, { by: y, party: null, record })).toMatchObject(twoParties)
      expect(await approvePoint(o, at, { by: y, party: client, record })).toMatchObject(done)
      for (const [table, name] of [
        ['step_point', 'point approved'],
        ['step_instance', 'approved'],
      ] as const) {
        expect(
          await attempt(o, `update ${table} set created_at = created_at where id = $1`, [id(name)]),
          name,
        ).toMatchObject({ ok: false, code: PG.frozenRow })
      }
    })
  })
})
