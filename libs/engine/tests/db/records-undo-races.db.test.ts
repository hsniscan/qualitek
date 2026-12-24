// Undoing while others write (decision 0019 §6; "Testler", "Yarış"): one operation is undone once, whoever comes first;
// what somebody writes in between is either undone with it or left and told; and how many statements it takes does not
// hang on how many records there are. What waits is told by what it begins again for, never from the time.
import { AsyncLocalStorage } from 'node:async_hooks'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import pg from 'pg'
import { ProjectBusyError } from '@qualitek/db/query'
import type { Undid } from '../../src/index.ts'
import type { RequestRow, Wrote } from '../../src/records/write/index.ts'
import { brokenRules, recordOf } from './write-checks.ts'
import {
  changed,
  erased,
  openWriteDatabase,
  opening,
  refusalsOf,
  row,
  undoing,
  writtenOf,
} from './write-world.ts'
import type { WriteDatabase, WriteProject, Writer } from './write-world.ts'

let db: WriteDatabase
let holder: pg.Client
let at: WriteProject
let boss: Writer
let other: Writer
beforeAll(async () => {
  db = await openWriteDatabase()
  holder = await db.another()
})
afterAll(() => db.close())
beforeEach(async () => {
  at = await db.project()
  boss = await db.person(at, ['opener'])
  other = await db.person(at, ['opener'])
})

async function did(rows: readonly RequestRow[], who = boss): Promise<string> {
  const wrote = await db.write(at, who, opening(rows))
  expect(refusalsOf(wrote)).toEqual([])
  return writtenOf(wrote).operationId ?? ''
}
const outcomes = (all: readonly Undid[]): readonly string[] =>
  all.map(({ outcome }) => outcome).sort()

describe('the same operation, undone by several at the same moment', () => {
  it('is undone once; the others are told that it was', async () => {
    for (let turn = 0; turn < 6; turn += 1) {
      const box = row('box', { box_no: `B${String(turn)}` })
      await did([box])
      const opened = await did([row('box', { box_no: `D${String(turn)}` })])
      const renamed = await did([changed('box', box.id, 1, { box_no: `C${String(turn)}` })])
      const undo = (operation: string): Promise<Undid[]> =>
        Promise.all([boss, other, boss].map((who) => db.write(at, who, undoing(operation))))
      expect(outcomes(await undo(renamed))).toEqual([
        ...['already_reverted', 'already_reverted', 'reverted'],
      ])
      expect((await recordOf(db.owner, box.id)).key).toBe(`B${String(turn)}`)
      // of one that opened a record as well: the operation itself is told of no more
      expect(outcomes(await undo(opened))).toEqual([
        ...['already_reverted', 'already_reverted', 'reverted'],
      ])
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })
})

/** `work`, and before its first statement that says `when` somebody else does `what`, which is no part of it. */
async function between<T>(
  work: () => Promise<T>,
  when: RegExp,
  what: () => Promise<unknown>,
): Promise<T> {
  const outside = AsyncLocalStorage.snapshot()
  const send = Reflect.get(pg.Client.prototype, 'query') as (...all: unknown[]) => unknown
  let isFirst = true
  const spy = vi.spyOn(pg.Client.prototype, 'query')
  spy.mockImplementation(function (this: pg.Client, ...all: unknown[]) {
    const [asked] = all as [string | { text?: string }]
    const text = typeof asked === 'string' ? asked : (asked.text ?? '')
    if (!isFirst || !when.test(text)) return send.apply(this, all)
    isFirst = false
    return outside(what).then(() => send.apply(this, all))
  })
  try {
    return await work()
  } finally {
    spy.mockRestore()
    expect(isFirst).toBe(false)
  }
}

it('one that is undone between the look at it and the lock on it is not undone twice', async () => {
  const box = row('box', { box_no: 'B1' })
  await did([box])
  const operation = await did([changed('box', box.id, 1, { box_no: 'B2' })])
  const undid = await between(
    () => db.write(at, boss, undoing(operation)),
    /from operation o [^;]* for no key update nowait/u,
    async () => {
      expect((await db.write(at, other, undoing(operation))).outcome).toBe('reverted')
    },
  )
  expect(undid.outcome).toBe('already_reverted')
})

describe('what somebody writes between the look at the records and the lock on them', () => {
  const LOCK = /app_lock_records/u
  type Reverted = Extract<Undid, { readonly outcome: 'reverted' }>
  async function undoneAfter(
    operation: string,
    what: () => Promise<unknown>,
    { when = LOCK, restarts = [] }: { when?: RegExp; restarts?: string[] } = {},
  ): Promise<Reverted> {
    const wait = { onRestart: (reason: string) => restarts.push(reason) }
    const undid = await between(() => db.write(at, boss, undoing(operation), wait), when, what)
    if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
    return undid
  }
  const codes = ({ skipped }: Reverted): readonly string[] => skipped.map(({ code }) => code)

  /** A ticket whose link to a box one operation took away. */
  async function shelved(): Promise<readonly [box: string, operation: string]> {
    const box = row('box', { box_no: 'B' })
    const ticket = row('ticket', { title: 't', shelf: { id: box.id } })
    await did([box, ticket])
    return [box.id, await did([changed('ticket', ticket.id, 1, { shelf: null })])]
  }

  it('what a link would point to again is deleted: the link stays away', async () => {
    const [box, operation] = await shelved()
    const undid = await undoneAfter(operation, () => did([erased('box', box, 1)], other))
    expect(codes(undid)).toEqual(['target_deleted'])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('and once the link is on its way back, whoever deletes it waits and is refused', async () => {
    const [box, operation] = await shelved()
    const later: Promise<Wrote>[] = []
    const undid = await undoneAfter(
      operation,
      async () => {
        let held = (): void => undefined
        const isHeld = new Promise<void>((resolve) => {
          held = resolve
        })
        const erasing = db.write(at, other, opening([erased('box', box, 1)]), {
          onRestart: () => {
            held()
          },
        })
        later.push(erasing)
        // it is held up, or it was done, before the undoing goes on
        await Promise.race([isHeld, erasing])
      },
      { when: /insert into operation/u },
    )
    const refused = (await Promise.all(later)).map(refusalsOf)
    expect([undid.records, refused]).toEqual([1, [['record_linked']]])
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('something new hangs on a number: it begins again, and that is renamed too', async () => {
    const box = row('box', { box_no: 'B1' })
    await did([box])
    const operation = await did([changed('box', box.id, 1, { box_no: 'B2' })])
    const part = row('part', { part_no: 'P', box: { id: box.id } })
    const restarts: string[] = []
    await undoneAfter(operation, () => did([part], other), { restarts })
    // the part was not among what it had locked
    expect(restarts).toContain('grown')
    expect((await recordOf(db.owner, part.id)).key).toBe('B1|P')
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it.each<[string, (link: string) => object, object[]]>([
    [
      'writes beside a link',
      (link) => ({ update: [{ link, through: { hours: 8 } }] }),
      [{ through: { hours: 8 } }],
    ],
    ['ends it', (link) => ({ remove: [link] }), []],
  ])('somebody %s: it is left as they made it', async (_what, crew, links) => {
    const person = row('person', { name: 'n', employer: at.us })
    const thing = row('thing', { mark: 'M' })
    await did([person, thing])
    const add = [{ id: person.id, through: { hours: 1 } }]
    const operation = await did([changed('thing', thing.id, 1, { crew: { add } })])
    const link = (await recordOf(db.owner, thing.id)).links[0]?.id ?? ''
    const undid = await undoneAfter(operation, () =>
      did([changed('thing', thing.id, 2, { crew: crew(link) })], other),
    )
    expect([undid.operationId, ...codes(undid)]).toEqual([null, 'changed'])
    expect((await recordOf(db.owner, thing.id)).links).toMatchObject(links)
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a record is given to another company: whoever sees only their own may no more', async () => {
    const near = await db.person(at, ['near_opener'])
    const box = row('box', { box_no: 'B', holder: at.us })
    await did([box])
    const operation = await did([changed('box', box.id, 1, { box_no: 'B2' })], near)
    const undid = await between(
      () => db.write(at, near, undoing(operation)),
      LOCK,
      () => did([changed('box', box.id, 2, { holder: at.them })], other),
    )
    expect(undid.outcome).toBe('forbidden')
    expect((await recordOf(db.owner, box.id)).key).toBe('B2')
  })
})

describe('undoing beside others who write', () => {
  it('what they write to the same records is left, or was undone before they wrote', async () => {
    const things = Array.from({ length: 20 }, (_v, i) =>
      row('thing', { mark: `M${String(i)}`, weight: 1 }),
    )
    await did(things)
    for (let turn = 0; turn < 6; turn += 1) {
      const versions = await Promise.all(
        things.map(async ({ id }) => (await recordOf(db.owner, id)).version),
      )
      const operation = await did(
        things.map(({ id }, i) => changed('thing', id, versions[i] ?? 0, { weight: 2 })),
      )
      const [undid, wrote] = await Promise.all([
        db.write(at, boss, undoing(operation)),
        db.write(
          at,
          other,
          opening(
            things
              .map(({ id }, i) => changed('thing', id, (versions[i] ?? 0) + 1, { weight: 9 }))
              .reverse(),
          ),
        ),
      ])
      if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
      const written = new Set(writtenOf(wrote).written)
      const left = new Set(undid.skipped.map(({ id }) => id))
      // each record either way, and none both ways
      for (const { id } of things) {
        expect(left.has(id)).toBe(written.has(id))
        expect((await recordOf(db.owner, id)).data['weight']).toBe(written.has(id) ? 9 : 1)
      }
      await did(
        await Promise.all(
          things.map(async ({ id }) =>
            changed('thing', id, (await recordOf(db.owner, id)).version, { weight: 1 }),
          ),
        ),
      ).catch(() => undefined)
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a link to a record that is just going keeps it, or is refused', async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      const box = row('box', { box_no: `B${String(turn)}` })
      const operation = await did([box])
      const [undid, wrote] = await Promise.all([
        db.write(at, boss, undoing(operation)),
        db.write(at, other, opening([row('part', { part_no: 'P', box: { id: box.id } })])),
      ])
      const isLinked = writtenOf(wrote).written.length === 1
      expect(undid).toMatchObject({
        outcome: 'reverted',
        records: isLinked ? 0 : 1,
        skipped: isLinked ? [{ code: 'linked' }] : [],
      })
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('a number somebody takes in the same moment is theirs, or it comes back', async () => {
    for (let turn = 0; turn < 8; turn += 1) {
      const name = `B${String(turn)}`
      const box = row('box', { box_no: name })
      await did([box])
      const operation = await did([erased('box', box.id, 1)])
      const [undid, wrote] = await Promise.all([
        db.write(at, boss, undoing(operation)),
        db.write(at, other, opening([row('box', { box_no: name })])),
      ])
      if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
      expect(undid.records + writtenOf(wrote).written.length).toBe(1)
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('whoever may not undo it is told so at once, and keeps nobody waiting', async () => {
    const thing = row('thing', { mark: 'M' })
    await did([thing])
    const operation = await did([changed('thing', thing.id, 1, { weight: 2 })])
    const onlooker = await db.person(at, ['onlooker'])
    const restarts: string[] = []
    await holder.query('begin')
    await holder.query('select 1 from record where id = $1 for update', [thing.id])
    const wait = { limitMs: 400, onRestart: (reason: string) => restarts.push(reason) }
    const undid = await db.write(at, onlooker, undoing(operation), wait)
    await holder.query('rollback')
    expect([undid.outcome, restarts]).toEqual(['forbidden', []])
  })

  it('waits for a record without a connection, and gives up in the end', async () => {
    const box = row('box', { box_no: 'B1' })
    await did([box])
    const operation = await did([changed('box', box.id, 1, { box_no: 'B2' })])
    const restarts: string[] = []
    await holder.query('begin')
    await holder.query('select 1 from record where id = $1 for update', [box.id])
    const wait = { limitMs: 400, queueAfterMs: 60_000, onRestart: (r: string) => restarts.push(r) }
    await expect(db.write(at, boss, undoing(operation), wait)).rejects.toThrow(ProjectBusyError)
    expect(restarts.length).toBeGreaterThan(1)
    expect(new Set(restarts)).toEqual(new Set(['locked']))
    await holder.query('commit')
    expect((await db.write(at, boss, undoing(operation))).outcome).toBe('reverted')
  })
})

it('takes as many statements for three hundred records as for one', async () => {
  const statements = async (count: number): Promise<readonly number[]> => {
    const tag = `${String(count)}-`
    const [box, spare] = [row('box', { box_no: `${tag}a` }), row('box', { box_no: `${tag}b` })]
    const person = row('person', { name: tag, employer: at.us })
    await did([box, spare, person])
    const parts = Array.from({ length: count }, (_v, i) =>
      row('part', { part_no: `${tag}${String(i)}`, box: { id: box.id } }),
    )
    const things = parts.map(({ id }, i) =>
      row('thing', {
        mark: `${tag}${String(i)}`,
        part: { id },
        friends: { add: [{ id: person.id }] },
      }),
    )
    const opened = await did([...parts, ...things])
    const moved = await did(
      things.map(({ id }, i) =>
        changed('thing', id, 1, {
          ...{ mark: `${tag}x${String(i)}`, weight: 1, friends: { replace: [] } },
          readings: { add: [{ point: 'a' }] },
        }),
      ),
    )
    const deleted = await did(things.map(({ id }) => erased('thing', id, 2)))
    const counts: number[] = []
    for (const operation of [deleted, moved, opened]) {
      const spy = vi.spyOn(pg.Client.prototype, 'query')
      const undid = await db.write(at, boss, undoing(operation))
      const sent = spy.mock.calls.length
      spy.mockRestore()
      expect(undid).toMatchObject({ outcome: 'reverted', skipped: [] })
      counts.push(sent)
    }
    return counts
  }
  const one = await statements(1)
  expect(await statements(300)).toEqual(one)
  for (const sent of one) expect(sent).toBeLessThan(75)
})
