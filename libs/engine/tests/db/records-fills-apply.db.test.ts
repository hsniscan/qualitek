// The rules of a table put to the records that stand (decision 0030 §5, §6; F11 to F16): counted, written as one
// operation, and undone. Who may is a table of its own (fill-rights.test.ts); at random it is all asked again in
// fills-random.db.test.ts.
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sql } from '@qualitek/db/query'
import { compileAccess, compileRecords, effectiveAccess, tellOperations } from '../../src/index.ts'
import type { AppliedFills, FillsCount } from '../../src/index.ts'
import { FILLED_DEFINITION, PUTTING_DEFINITION, withRule } from '../records/filled-types.ts'
import {
  applying,
  brokenIn,
  counting,
  countText,
  filledProject,
  openFilledDatabase,
  stayed,
} from './filled-world.ts'
import type { FilledProject } from './filled-world.ts'
import { recordOf } from './write-checks.ts'
import { changed, opening, row, undoing } from './write-world.ts'
import type { Work, WriteDatabase, Writer } from './write-world.ts'

let db: WriteDatabase
let p: FilledProject
beforeAll(async () => {
  db = await openFilledDatabase(PUTTING_DEFINITION)
})
afterAll(() => db.close())
beforeEach(async () => {
  p = await filledProject(db)
  chief = await db.person(p.at, ['chief'])
})
let chief: Writer

const query = async <T>(text: string, ...values: unknown[]): Promise<readonly T[]> =>
  (await db.owner.query(text, values)).rows as T[]
/** Everything that is written of the project. */
const written = async (): Promise<readonly number[]> => {
  const all = await Promise.all(
    ['operation', 'record_change'].map((table) =>
      query(`select 1 from ${table} where project_id = $1`, p.at.projectId),
    ),
  )
  return all.map(({ length }) => length)
}
const count = (who: Writer = chief): Promise<FillsCount | null> => db.write(p.at, who, counting())
const said = async (who?: Writer): Promise<string> => countText(await count(who))
const seenNow = async (): Promise<string> => (await count())?.seen ?? ''
/** 'seam 2, bolt 0', or why not. */
const textOf = (applied: AppliedFills): string =>
  'types' in applied
    ? applied.types.map(({ type, changed: n }) => `${type} ${String(n)}`).join(', ')
    : applied.outcome
const apply = async (who: Writer = chief): Promise<AppliedFills> =>
  db.write(p.at, who, applying(await seenNow()))
const idOf = (applied: AppliedFills): string =>
  'operationId' in applied ? (applied.operationId ?? 'nothing') : applied.outcome
const states = (ids: readonly string[]): Promise<readonly string[]> => Promise.all(ids.map(p.state))

const TEN = { size_min: 2, rates: { w1: { percent: 10 } } }

describe('the records that stand', () => {
  it('are counted and then written as one operation, by the engine, and undone as one', async () => {
    const before = [await p.seam({ size: 4 }), await p.seam({ size: 1 }), await p.seam({ size: 2 })]
    const old = await states(before)
    await p.norm({ ...TEN, flat: 20 })
    expect(await said()).toBe('seam 2 kept 0, bolt 0 kept 0')
    const applied = await apply()
    expect(textOf(applied)).toBe('seam 2, bolt 0')
    expect(await states(before)).toEqual([
      'size 4 | flat 20 N-1 | w1 10 N-1',
      'size 1 | flat 100 -',
      'size 2 | flat 20 N-1 | w1 10 N-1',
    ])
    const [operation] = await query<{ kind: string; source_ref: string; record_count: number }>(
      'select kind, source_ref, record_count from operation where id::text = $1',
      idOf(applied),
    )
    expect(operation).toEqual({ kind: 'rule_apply', source_ref: 'norm', record_count: 2 })
    const one = [
      'flat 100>20',
      'flat_rule ->N-1',
      'looks.share[w1] ->10',
      'looks.share_rule[w1] ->N-1',
    ]
    const each = one.flatMap((text) => [`${text} engine`, `${text} engine`])
    expect(await p.history(idOf(applied))).toEqual(each)
    expect(await said()).toBe('seam 0 kept 0, bolt 0 kept 0')
    expect(await said()).toBe(await said())
    expect((await recordOf(db.owner, before[0] ?? '')).version).toBe(2)

    const undo = await p.undo(idOf(applied), chief)
    expect(await states(before)).toEqual(old)
    expect(stayed.get(undo)).toBe('')
    expect(await said()).toBe('seam 2 kept 0, bolt 0 kept 0')
    // and that is undone as well
    await p.undo(undo, chief)
    expect(await said()).toBe('seam 0 kept 0, bolt 0 kept 0')
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('keep what a person has written, and are told apart only where a rule says something else', async () => {
    const typed = async (values: object, rates: object): Promise<string> => {
      const id = await p.seam(values)
      await p.set(id, rates)
      return id
    }
    const ids = [
      // another one than the rule, the same as the rule, and one no rule says anything of
      await typed({ size: 4 }, { looks: { w1: { share: 50 } } }),
      await typed({ size: 4 }, { looks: { w1: { share: 10 } } }),
      await typed({ size: 4 }, { looks: { w2: { share: 50 } } }),
      await typed({ size: 1 }, { looks: { w1: { share: 50 } } }),
      // a person's hundred is no default, and the other rate of the record is filled in
      await p.seam({ size: 4, flat: 100 }),
    ]
    await p.norm({ ...TEN, flat: 20 })
    expect(await said()).toBe('seam 4 kept 2, bolt 0 kept 0')
    await apply()
    expect(await states(ids)).toEqual([
      'size 4 | flat 20 N-1 | w1 50 -',
      'size 4 | flat 20 N-1 | w1 10 -',
      'size 4 | flat 20 N-1 | w1 10 N-1 | w2 50 -',
      'size 1 | flat 100 - | w1 50 -',
      'size 4 | flat 100 - | w1 10 N-1',
    ])
    expect(await said()).toBe('seam 0 kept 2, bolt 0 kept 0')
  })

  it('lose what a rule gave that is no more, and get back what they may have without it', async () => {
    const norm = await p.norm({ ...TEN, flat: 20 })
    const id = await p.seam({ size: 4 })
    expect(await p.state(id)).toBe('size 4 | flat 20 N-1 | w1 10 N-1')
    await p.set(norm, { size_min: 5 })
    expect(await said()).toBe('seam 1 kept 0, bolt 0 kept 0')
    await apply()
    expect(await p.state(id)).toBe('size 4 | flat 100 -')
  })

  it('of all types of the table are one operation, counted type by type', async () => {
    const bolt = row('bolt', { bolt_no: 'B1', size: 3 })
    await p.did([bolt], chief)
    const seams = [await p.seam({ size: 4 }), await p.seam({ size: 4 })]
    await p.norm({ size_min: 2, flat: 20 })
    expect(await said()).toBe('seam 2 kept 0, bolt 1 kept 0')
    const applied = await apply()
    expect(textOf(applied)).toBe('seam 2, bolt 1')
    expect(await states([...seams, bolt.id])).toEqual([
      ...['size 4 | flat 20 N-1', 'size 4 | flat 20 N-1', 'size 3 | flat 20 N-1'],
    ])
    await p.undo(idOf(applied), chief)
    expect(await said()).toBe('seam 2 kept 0, bolt 1 kept 0')
  })

  it('are each asked by all their criteria, also when many are asked at once', async () => {
    const seams = [
      ...[{ size: 4, kind: 'red' }, { size: 4, kind: 'blue' }, { size: 4 }],
      ...[
        { size: 4, kind: 'red', grade: 'left' },
        { size: 4, kind: 'red', made: '2026-01-31' },
      ],
    ]
    const ids: string[] = []
    for (const values of seams) ids.push(await p.seam({ looks: { w2: { share: 1 } }, ...values }))
    await p.norm({ kinds: ['red'], rates: { w1: { percent: 10 } } })
    await p.norm({ grade: 'left', rates: { w1: { percent: 20 } } })
    await p.norm({ made_from: '2026-01-31', rates: { w1: { percent: 30 } } })
    expect(textOf(await apply())).toBe('seam 3, bolt 0')
    const rates = (await states(ids)).map((text) => /w1 (.+) \|/u.exec(text)?.[1] ?? '-')
    expect(rates).toEqual(['10 N-1', '-', '-', '20 N-2', '30 N-3'])
  })

  it('go back where nobody has touched them since, and the others stay and are told', async () => {
    const ids: string[] = []
    for (let i = 0; i < 4; i += 1) ids.push(await p.seam({ size: 4 }))
    await p.norm({ ...TEN, flat: 20 })
    const applied = idOf(await apply())
    const [, typed = '', moved = '', emptied = ''] = ids
    await p.set(typed, { flat: 60 })
    // the rates are the same with the new size, and the old ones were not worked out for it
    await p.set(moved, { size: 5 })
    await p.set(emptied, { size: 1 })
    const undone = await p.undo(applied, chief)
    expect(await states(ids)).toEqual([
      'size 4 | flat 100 -',
      'size 4 | flat 60 -',
      'size 5 | flat 20 N-1 | w1 10 N-1',
      'size 1 | flat 100 -',
    ])
    // in the order of the ids, which are random
    const told = stayed.get(undone)?.split('; ').toSorted()
    expect(told).toEqual(['changed flat', 'changed looks.share[w1],flat'])
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('are left alone in the bin, and nothing is written when all is as the rules say', async () => {
    const id = await p.seam({ size: 4 })
    await p.norm(TEN)
    await p.did([{ op: 'delete', type: 'seam', id, version: 1 }])
    expect(await said()).toBe('seam 0 kept 0, bolt 0 kept 0')
    const before = await written()
    const applied = await apply()
    expect([idOf(applied), textOf(applied)]).toEqual(['nothing', 'seam 0, bolt 0'])
    expect(await written()).toEqual(before)
  })
})

describe('who may not', () => {
  it.each(['opens_rules', 'chief'])('is not %s', async (role) => {
    await p.seam({ size: 4 })
    await p.norm(TEN)
    const who = await db.person(p.at, [role])
    expect(await said(who)).toBe('seam 1 kept 0, bolt 0 kept 0')
    expect(textOf(await apply(who))).toBe('seam 1, bolt 0')
  })

  it.each(['reads_rules', 'no_rules', 'near', 'only_seams', 'no_limit', 'no_share', 'reads_bolts'])(
    '%s is told nothing, writes nothing and undoes nothing of it',
    async (role) => {
      await p.seam({ size: 4, maker: p.at.us })
      await p.norm(TEN)
      const who = await db.person(p.at, [role])
      const before = await written()
      expect(await count(who)).toBeNull()
      expect(textOf(await apply(who))).toBe('forbidden')
      expect(textOf(await db.write(p.at, who, applying('', { table: 'none' })))).toBe('forbidden')
      expect(await written()).toEqual(before)
    },
  )

  it('may neither undo it nor undo its undoing, though the records are theirs to change', async () => {
    const [compiled, models] = [
      compileAccess(PUTTING_DEFINITION),
      compileRecords(PUTTING_DEFINITION),
    ]
    const id = await p.seam({ size: 4, maker: p.at.us })
    await p.norm(TEN)
    const offered = (who: Writer, role: string, operation: string): Promise<boolean | undefined> =>
      db.write(p.at, who, async (tx) => {
        const access = effectiveAccess(compiled, {
          ...{
            accountOwner: false,
            isMember: true,
            roleKeys: [role],
            partyId: p.at.us,
            people: null,
          },
        })
        const reader = { access, models, userId: who.userId, at: p.at }
        const all = await tellOperations(tx, reader, null, { limit: 50 })
        return all.find((one) => one.id === operation)?.canRevert
      })
    const others = ['no_rules', 'near', 'only_seams', 'reads_rules', 'no_limit']
    const people = new Map<string, Writer>()
    for (const role of others) people.set(role, await db.person(p.at, [role]))
    const refuses = async (operation: string): Promise<void> => {
      const before = await written()
      for (const [role, who] of people) {
        expect(await p.undo(operation, who), role).toBe('forbidden')
        expect(await offered(who, role, operation), role).toBe(false)
      }
      expect(await written()).toEqual(before)
      expect(await offered(chief, 'chief', operation)).toBe(true)
    }
    const applied = idOf(await apply())
    await refuses(applied)
    const undone = await p.undo(applied, chief)
    await refuses(undone)
    await refuses(await p.undo(undone, chief))
    // what they wrote themselves they undo as ever, with what the rules wrote beside it
    const own = people.get('no_rules') ?? chief
    const operation = await p.set(id, { size: 1 }, own)
    expect(await offered(own, 'no_rules', operation)).toBe(true)
    const back = await p.undo(operation, own)
    expect(await p.state(id)).toBe('size 4 | flat 100 - | w1 10 N-1')
    expect(await offered(own, 'no_rules', back)).toBe(true)
  })
})

describe('the rules the person has seen', () => {
  it('are written and no others: when one has changed, the new count is told and nothing written', async () => {
    const ids = [await p.seam({ size: 4 }), await p.seam({ size: 2 })]
    const norm = await p.norm(TEN)
    const seen = await seenNow()
    await p.set(norm, { size_min: 3 })
    const before = await written()
    const applied = await db.write(p.at, chief, applying(seen))
    expect(applied.outcome).toBe('rules_changed')
    const now = 'now' in applied ? applied.now : null
    expect(countText(now)).toBe('seam 1 kept 0, bolt 0 kept 0')
    expect(await written()).toEqual(before)
    // with what they were told they go on
    expect(textOf(await db.write(p.at, chief, applying(now?.seen ?? '')))).toBe('seam 1, bolt 0')
    expect(await states(ids)).toEqual(['size 4 | flat 100 - | w1 10 N-1', 'size 2 | flat 100 -'])
  })

  it('are others when one is added or deleted, and the same when a record changes', async () => {
    const seam = await p.seam({ size: 4 })
    const norm = await p.norm(TEN)
    const first = await seenNow()
    await p.set(seam, { size: 5 })
    expect(await seenNow()).toBe(first)
    const more = await p.norm({ size_min: 9 })
    const second = await seenNow()
    await p.did([{ op: 'delete', type: 'norm', id: more, version: 1 }])
    expect(await seenNow()).toBe(first)
    await p.set(norm, { flat: 5 })
    expect(new Set([first, second, await seenNow()]).size).toBe(3)
  })

  it('are others in a new version of the definition, which may read them in another way', async () => {
    const id = await p.seam({ size: 4 })
    await p.norm(TEN)
    const [seen, version] = [await seenNow(), randomUUID()]
    await query(
      `insert into definition_version (id, account_id, project_id, version_no, schema_version, document,
                                       parent_id, source, created_by)
       select $1, account_id, project_id, version_no + 1, schema_version, document, id, 'screen', created_by
         from definition_version where id = $2`,
      ...[version, p.at.versionId],
    )
    await query(
      'update project set current_definition_id = $1 where id = $2',
      ...[version, p.at.projectId],
    )
    expect((await db.write(p.at, chief, applying(seen))).outcome).toBe('rules_changed')
    expect(await p.state(id)).toBe('size 4 | flat 100 -')
    expect(textOf(await apply())).toBe('seam 1, bolt 0')
  })
})

describe('the same request again', () => {
  it('is told what the first one did, and writes nothing', async () => {
    const ids = [await p.seam({ size: 4 }), await p.seam({ size: 5 })]
    await p.norm(TEN)
    const [requestId, seen] = [randomUUID(), await seenNow()]
    const first = await db.write(p.at, chief, applying(seen, { requestId }))
    await p.set(ids[0] ?? '', { size: 1 })
    const before = await written()
    const again = await db.write(p.at, chief, applying(seen, { requestId }))
    expect([again.outcome, idOf(again), textOf(again)]).toEqual([
      ...['replayed', idOf(first), 'seam 2, bolt 0'],
    ])
    expect(await written()).toEqual(before)
    // the id belongs to that and to nothing else
    const wrote = await db.write(
      ...([
        p.at,
        chief,
        opening([changed('seam', ids[1] ?? '', 2, { size: 9 })], { requestId }),
      ] as const),
    )
    expect(wrote).toMatchObject({ outcome: 'replayed', written: [], notWritten: [ids[1]] })
    const undid = await db.write(p.at, chief, undoing(idOf(first), { requestId }))
    expect(undid.outcome).toBe('request_taken')
  })

  it('of a write is no request to put the rules', async () => {
    const [requestId, id] = [randomUUID(), await p.seam({ size: 4 })]
    await p.norm(TEN)
    await db.write(p.at, chief, opening([changed('seam', id, 1, { words: 'a' })], { requestId }))
    const taken = await db.write(p.at, chief, applying(await seenNow(), { requestId }))
    expect(taken.outcome).toBe('request_taken')
    const other = await db.write(p.at, chief, applying('', { person: p.boss.userId }))
    expect(other.outcome).toBe('person_changed')
  })
})

describe('while others write', () => {
  const waiting = async (): Promise<boolean> =>
    (
      await query(
        `select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`,
      )
    ).length > 0
  async function until(is: () => Promise<boolean>): Promise<void> {
    const end = performance.now() + 15_000
    while (!(await is())) {
      if (performance.now() > end) throw new Error('never')
      await sleep(3)
    }
  }
  let holder: pg.Client
  beforeAll(async () => {
    holder = await db.another()
  })
  /**
   * The rules are put to the records while somebody else writes one of them: it was found already and is waited for in
   * the database, `meanwhile` happens, and then the other one is done. No `data`: it is deleted.
   */
  async function inTheWay(
    id: string,
    data: object,
    meanwhile = () => Promise.resolve(),
  ): Promise<AppliedFills> {
    const seen = await seenNow()
    await holder.query('begin')
    await holder.query(
      `update record set data = data || $1, version = version + 1,
                         deleted_at = case when $1 = '{}'::jsonb then now() end,
                         deleted_by = case when $1 = '{}'::jsonb then created_by end where id = $2`,
      [JSON.stringify(data), id],
    )
    const result = db.write(p.at, chief, applying(seen), { queueAfterMs: 0 })
    try {
      await until(waiting)
      await meanwhile()
    } finally {
      await holder.query('commit')
    }
    return result
  }

  it('writes a record as it is when nobody else writes it any more', async () => {
    const [id, other] = [await p.seam({ size: 4 }), await p.seam({ size: 4 })]
    await p.norm(TEN)
    await p.norm({ size_min: 8, rates: { w1: { percent: 40 } } })
    expect(textOf(await inTheWay(id, { size: 9 }))).toBe('seam 2, bolt 0')
    expect(await states([id, other])).toEqual([
      ...['size 9 | flat 100 - | w1 40 N-2', 'size 4 | flat 100 - | w1 10 N-1'],
    ])
  })

  it('leaves out one that needs nothing any more', async () => {
    const [id, other] = [await p.seam({ size: 4 }), await p.seam({ size: 4 })]
    await p.norm(TEN)
    expect(textOf(await inTheWay(id, { size: 1 }))).toBe('seam 1, bolt 0')
    expect(await states([id, other])).toEqual([
      ...['size 1 | flat 100 -', 'size 4 | flat 100 - | w1 10 N-1'],
    ])
    expect((await recordOf(db.owner, id)).version).toBe(2)
  })

  it('leaves out one that was deleted meanwhile', async () => {
    const [id, other] = [await p.seam({ size: 4 }), await p.seam({ size: 4 })]
    await p.norm(TEN)
    expect(textOf(await inTheWay(id, {}))).toBe('seam 1, bolt 0')
    expect(await p.state(other)).toBe('size 4 | flat 100 - | w1 10 N-1')
  })

  it('writes nothing by rules that have changed since the records were found', async () => {
    const id = await p.seam({ size: 4 })
    const norm = await p.norm(TEN)
    const before = await written()
    const applied = await inTheWay(id, { words: 'x' }, async () => {
      await p.set(norm, { rates: { w1: { percent: 70 } } })
    })
    expect(applied.outcome).toBe('rules_changed')
    // the rule alone
    expect((await written())[0]).toBe((before[0] ?? 0) + 1)
    expect(await p.state(id)).toBe('size 4 | flat 100 -')
  })

  it('and somebody else puts them to the records too: each record is written once', async () => {
    const ids: string[] = []
    for (let i = 0; i < 20; i += 1) ids.push(await p.seam({ size: 1 + (i % 4) }))
    await p.norm(TEN)
    const other = await db.person(p.at, ['chief'])
    const seen = await seenNow()
    const all = await Promise.all(
      [chief, other, chief].map((who) => db.write(p.at, who, applying(seen))),
    )
    expect(all.map(textOf).toSorted()).toEqual([
      'seam 0, bolt 0',
      'seam 0, bolt 0',
      'seam 15, bolt 0',
    ])
    expect(await said()).toBe('seam 0 kept 0, bolt 0 kept 0')
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('ends as if one came after the other when the records are written at the same time', async () => {
    const ids: string[] = []
    for (let i = 0; i < 8; i += 1) ids.push(await p.seam({ size: 1 }))
    await p.norm(TEN)
    await p.norm({ size_min: 4, rates: { w1: { percent: 30 } } })
    for (let round = 0; round < 4; round += 1) {
      const seen = await seenNow()
      await Promise.all([
        ...ids.map((id, i) => p.set(id, { size: 1 + ((i + round) % 5) })),
        db.write(p.at, chief, applying(seen)),
      ])
      expect(await said()).toBe('seam 0 kept 0, bolt 0 kept 0')
    }
    expect(await brokenIn(db, p.at)).toEqual([])
  })

  it('gives up when a record stays locked, has written nothing, and does it once when asked again', async () => {
    const ids = [await p.seam({ size: 4 }), await p.seam({ size: 4 })]
    await p.norm(TEN)
    const [requestId, seen, before] = [randomUUID(), await seenNow(), await written()]
    await holder.query('begin')
    await holder.query('select 1 from record where id = $1 for update', [ids[1]])
    try {
      await expect(
        db.write(p.at, chief, applying(seen, { requestId }), { limitMs: 400 }),
      ).rejects.toThrow(/turn of the project/u)
      expect(await written()).toEqual(before)
    } finally {
      await holder.query('commit')
    }
    const first = await db.write(p.at, chief, applying(seen, { requestId }))
    const again = await db.write(p.at, chief, applying(seen, { requestId }))
    expect([textOf(first), again.outcome, idOf(again)]).toEqual([
      ...['seam 2, bolt 0', 'replayed', idOf(first)],
    ])
  })
})

describe('a rule that is not for what stands', () => {
  it('is neither counted nor put to it, and nobody may ask for it', async () => {
    const own = await openFilledDatabase(withRule({ bulk: false }))
    try {
      const q = await filledProject(own)
      const id = await q.seam({ size: 4 })
      await q.norm(TEN)
      expect(await own.write(q.at, q.boss, counting())).toBeNull()
      expect((await own.write(q.at, q.boss, applying(''))).outcome).toBe('forbidden')
      expect(await q.state(id)).toBe('size 4 | flat 100 -')
    } finally {
      await own.close()
    }
  })
})

describe('ten thousand records', () => {
  /** As on the server: no statement may take longer. */
  const limited =
    <T>(work: Work<T>): Work<T> =>
    async (tx, writer) => {
      await sql`set local statement_timeout = 5000`.execute(tx)
      return work(tx, writer)
    }

  it('are written and undone, and one more is too many', { timeout: 240_000 }, async () => {
    const own = await openFilledDatabase(FILLED_DEFINITION)
    try {
      const q = await filledProject(own)
      const { accountId, projectId, versionId } = q.at
      await own.owner.query(
        `insert into record (id, account_id, project_id, type, key, data, definition_version_id, created_by, updated_by)
         select gen_random_uuid(), $1, $2, 'seam', 'T' || n,
                jsonb_build_object('seam_no', 'T' || n, 'size', 1 + n % 7), $3, $4, $4
           from generate_series(1, 10001) n`,
        [accountId, projectId, versionId, q.boss.userId],
      )
      await q.norm({ flat: 20, rates: { w1: { percent: 10 }, w2: { percent: 5 } } })
      const asked = await own.write(q.at, q.boss, limited(counting()))
      expect(countText(asked)).toBe('too many')
      const seen = asked?.seen ?? ''
      const refused = await own.write(q.at, q.boss, limited(applying(seen)))
      expect(refused).toEqual({ outcome: 'too_many_records' })
      const operations = `select 1 from operation where project_id = $1 and kind = 'rule_apply'`
      expect((await own.owner.query(operations, [projectId])).rows).toEqual([])

      const [one] = (
        await own.owner.query<{ id: string }>(`select id from record where key = 'T1'`)
      ).rows
      await q.did([{ op: 'delete', type: 'seam', id: one?.id ?? '', version: 1 }])
      expect(await q.count()).toBe('seam 10000 kept 0')
      const applied = await own.write(q.at, q.boss, limited(applying(seen)))
      expect(textOf(applied)).toBe('seam 10000')
      expect(await q.count()).toBe('seam 0 kept 0')
      // the statements that wrote the history: none with more rows than fit into the time
      const { rows: statements } = await own.owner.query<{ n: number }>(
        `select count(*)::int as n from record_change where operation_id::text = $1 group by cmin::text`,
        [idOf(applied)],
      )
      expect(statements.reduce((sum, { n }) => sum + n, 0)).toBe(60_000)
      expect(Math.max(...statements.map(({ n }) => n))).toBeLessThanOrEqual(20_000)

      const undid = await own.write(q.at, q.boss, limited(undoing(idOf(applied))))
      expect(undid).toMatchObject({ outcome: 'reverted', records: 10_000, skipped: [] })
      expect(await q.count()).toBe('seam 10000 kept 0')
      const { rows: back } = await own.owner.query(
        `select 1 from record where project_id = $1 and type = 'seam' and deleted_at is null and version = 3
            and data = jsonb_build_object('seam_no', key, 'size', 1 + substr(key, 2)::int % 7)`,
        [projectId],
      )
      expect(back).toHaveLength(10_000)
    } finally {
      await own.close()
    }
  })
})
