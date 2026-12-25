// Operations that are undone, and done again, in random worlds where others go on writing: against what the decision
// says of them, worked out in memory (undo-by-hand.ts). After every request each record is what the hand has, and after
// each world the rules that always hold (write-checks.ts), among them that the history alone tells what a record is.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asStored, someRequest, stored } from './random-requests.ts'
import { random } from './random-world.ts'
import { judgeUndo, nextMoment, operationOf } from './undo-by-hand.ts'
import type { HandAsker, HandOperation, Moment } from './undo-by-hand.ts'
import { judge } from './write-by-hand.ts'
import type { HandRecord, HandWorld } from './write-by-hand.ts'
import { brokenRules } from './write-checks.ts'
import { openWriteDatabase, opening, row, undoing, writtenOf } from './write-world.ts'
import type { WriteDatabase, Writer } from './write-world.ts'

/** More of them, for a longer look by hand: UNDO_WORLDS=100. */
const WORLDS = Number(process.env['UNDO_WORLDS'] ?? 12)
const REQUESTS = 90

let db: WriteDatabase
beforeAll(async () => {
  db = await openWriteDatabase()
})
afterAll(() => db.close())

type Who = readonly [Writer, HandAsker]
const totals = new Map<string, number>()
const count = (what: string): void => {
  totals.set(what, (totals.get(what) ?? 0) + 1)
}

describe('what is undone is what the decision says', () => {
  it.each(Array.from({ length: WORLDS }, (_v, i) => (i + 1) * 6_563))('world %i', async (seed) => {
    const next = random(seed)
    const pick = <T>(all: readonly T[]): T => all[Math.floor(next() * all.length)] as T
    const at = await db.project()
    const who = async (role: string, us: string | null, deletes: boolean): Promise<Who> => {
      const writer = await db.person(at, [role])
      return [writer, { userId: writer.userId, us, deletes }]
    }
    const boss = await who('opener', null, true)
    const near = await who('near_opener', at.us, true)
    const starter = await who('starter', null, false)
    const staff = [at.us, at.us, at.them, at.them].map((employer, i) =>
      row('person', { name: `N${String(i)}`, employer }),
    )
    writtenOf(await db.write(at, boss[0], opening(staff)))
    let world: HandWorld = {
      records: new Map(),
      people: new Map(staff.map(({ id }, i) => [id, i < 2 ? at.us : at.them])),
    }
    let now: Moment = new Map()
    const log: HandOperation[] = []
    const undone = new Set<string>()
    const isAsWorkedOut = async (said: string): Promise<void> => {
      const wanted = [...world.records.values()].map(asStored)
      const byId = (a: object, b: object): number =>
        (a as HandRecord).id < (b as HandRecord).id ? -1 : 1
      expect(await stored(db.owner, at), said).toEqual(wanted.sort(byId))
    }

    for (let n = 0; n < REQUESTS; n += 1) {
      const [writer, asker] = pick([boss, boss, near, starter])
      const open = log.filter(({ id }) => !undone.has(id))
      if (open.length > 3 && next() < 0.45) {
        // the last ones more often: of the old ones most was changed since
        const operation = next() < 0.7 ? pick(open.slice(-4)) : pick(open)
        const expected = judgeUndo({ world, now, who: asker, log, operation })
        const undid = await db.write(at, writer, undoing(operation.id))
        const said = `${asker.us === null ? '' : 'near '}${asker.deletes ? '' : 'starter '}${JSON.stringify(operation, null, 1)}`
        if (expected === 'no') {
          expect(['not_found', 'forbidden'], said).toContain(undid.outcome)
          await isAsWorkedOut(said)
          count('refused')
          continue
        }
        if (expected === 'linked') {
          expect(undid.outcome, said).toBe('record_linked')
          await isAsWorkedOut(said)
          count('refused, linked')
          continue
        }
        if (undid.outcome !== 'reverted') throw new Error(`${undid.outcome}: ${said}`)
        const stays = undid.skipped.map(({ id, code, fields }) =>
          code === 'key_taken' || fields.length === 0
            ? `${id} ${code}`
            : `${id} ${code} ${[...new Set(fields.map(({ path }) => path))].sort().join(',')}`,
        )
        expect(stays.sort(), said).toEqual(expected.stays)
        const whole = undid.skipped.flatMap((one) => (one.whole ? [one.id] : []))
        expect(whole.sort(), said).toEqual(expected.whole)
        expect(undid.records, said).toBe(expected.written.length)
        const before = now
        now = expected.moment
        world = { ...world, records: new Map([...now].map(([id, { r }]) => [id, r])) }
        await isAsWorkedOut(said)
        for (const { code } of undid.skipped) count(code)
        if (undid.operationId === null) continue
        undone.add(operation.id)
        count(log.indexOf(operation) >= 0 && operation.entries.length > 1 ? 'undone' : 'undone one')
        log.push(operationOf(undid.operationId, asker.userId, [before, now], expected.written))
        continue
      }
      const all = someRequest(next, world, { us: asker.us }, [at.us, at.them])
      const rows = all.filter(({ op }) => asker.deletes || (op !== 'delete' && op !== 'restore'))
      const judged = judge(world, { us: asker.us }, rows)
      const wrote = writtenOf(await db.write(at, writer, opening(rows)))
      const before = now
      now = nextMoment(before, judged.world)
      world = judged.world
      await isAsWorkedOut(JSON.stringify(rows, null, 1))
      if (wrote.operationId !== null)
        log.push(operationOf(wrote.operationId, asker.userId, [before, now], wrote.written))
    }
    expect(await brokenRules(db.owner, at)).toEqual([])
  })

  it('and the worlds had something of each to find', () => {
    const all = [
      ...[
        'undone',
        'undone one',
        'refused',
        'refused, linked',
        'changed',
        'linked',
        'record_deleted',
        'not_found',
      ],
      ...['key_taken', 'target_deleted', 'invalid'],
    ]
    for (const what of all) expect(totals.get(what) ?? 0, what).toBeGreaterThan(0)
  })
})
