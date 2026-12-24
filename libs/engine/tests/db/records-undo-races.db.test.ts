// Undoing while others write (decision 0019 §6; "Testler", "Yarış"): one operation is undone once, whoever comes first;
// what somebody writes in between is either undone with it or left and told; and how many statements it takes does not
// hang on how many records there are. What waits is told by what it begins again for, never from the time.
import { AsyncLocalStorage } from 'node:async_hooks'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import pg from 'pg'
import { ProjectBusyError } from '@qualitek/db/query'
import type { Undid } from '../../src/index.ts'
import type { RequestRow } from '../../src/records/write/index.ts'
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

it('one that is undone between the look at it and the lock on it is not undone twice', async () => {
  const box = row('box', { box_no: 'B1' })
  await did([box])
  const operation = await did([changed('box', box.id, 1, { box_no: 'B2' })])
  // the other one is no part of this request
  const outside = AsyncLocalStorage.snapshot()
  const send = Reflect.get(pg.Client.prototype, 'query') as (...all: unknown[]) => unknown
  let isFirst = true
  const spy = vi.spyOn(pg.Client.prototype, 'query')
  spy.mockImplementation(function (this: pg.Client, ...all: unknown[]) {
    const [asked] = all as [string | { text?: string }]
    const text = typeof asked === 'string' ? asked : (asked.text ?? '')
    if (!isFirst || !/from operation o [^;]* for no key update nowait/u.test(text))
      return send.apply(this, all)
    isFirst = false
    return outside(() => db.write(at, other, undoing(operation))).then((undid) => {
      expect(undid.outcome).toBe('reverted')
      return send.apply(this, all)
    })
  })
  try {
    expect((await db.write(at, boss, undoing(operation))).outcome).toBe('already_reverted')
  } finally {
    spy.mockRestore()
  }
  expect(isFirst).toBe(false)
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
