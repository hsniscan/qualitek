// Uploads, changes by hand and undoings in random order, against a small model of its own: each record remembers who has
// written into it, and what an upload may take back is worked out from that alone (decision 0034 §2, item 4). Texts that
// are linked at once, taken back and linked again are among them (decision 226).
import { randomUUID } from 'node:crypto'
import type { JsonObject } from '@qualitek/definition'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AHEAD, bindTexts } from '../../src/index.ts'
import type { ImportRow } from '../../src/index.ts'
import { f } from '../records/made-up.ts'
import { change } from '../support.ts'
import { brokenAfter, fresh, IMPORT_DEFINITION, next, uploadsOf } from './import-world.ts'
import { random } from './random-world.ts'
import { opening, openWriteDatabase, undoing, writtenOf } from './write-world.ts'
import type { WriteDatabase } from './write-world.ts'

/** More of them, for a longer look by hand: IMPORT_WORLDS=100. */
const WORLDS = Number(process.env['IMPORT_WORLDS'] ?? 12)
const STEPS = 40
const CELLS = ['words', 'note', 'inside'] as const

type Cell = (typeof CELLS)[number]
type Value = string | null
/** In the place of a link: a text that fits no record. */
const RED = '?red'
const isText = (value: Value): boolean => value === RED
interface Entry {
  /** The upload or the linking of texts, whose undoing counts as it; null: by hand. */
  readonly by: string | null
  readonly cell: Cell | 'opened'
}
interface Crate {
  readonly id: string
  readonly no: number
  readonly cells: Record<Cell, Value>
  readonly log: Entry[]
  version: number
  isThere: boolean
}
interface Write {
  readonly crate: Crate
  /** Null: the upload opened it. */
  readonly old: Partial<Record<Cell, Value>> | null
  readonly now: Partial<Record<Cell, Value>>
  /** Entries of the record from here on came later. */
  readonly from: number
}
interface Upload {
  readonly id: string
  readonly parts: (readonly Write[])[]
  isUndone: boolean
}
/** Texts linked at once: one operation, undone and brought back as a whole. */
interface Bind {
  /** Of the first one. */
  readonly id: string
  /** What is undone next, and what stood where it wrote: a text that somebody emptied stays empty. */
  last: string
  on: ReadonlyMap<Crate, Value>
  isUndone: boolean
}

let db: WriteDatabase
beforeAll(async () => {
  const done = f('date', { happened: true })
  db = await openWriteDatabase(
    change(IMPORT_DEFINITION, { at: ['record_types', 'crate', 'fields', 'packed'], set: done }),
  )
})
afterAll(() => db.close())

const seen = new Map<string, number>()
const count = (what: string, by = 1): void => {
  seen.set(what, (seen.get(what) ?? 0) + by)
}

describe('what an upload takes back is what the model says', () => {
  it.each(Array.from({ length: WORLDS }, (_v, i) => (i + 1) * 7_919))('world %i', async (seed) => {
    const roll = random(seed)
    const below = (n: number): number => Math.floor(roll() * n)
    const pick = <T>(all: readonly T[]): T => all[below(all.length)] as T
    const at = await db.project()
    const [boss, other] = [await db.person(at, ['loader']), await db.person(at, ['loader'])]
    const up = uploadsOf(db, at)
    const crates: Crate[] = []
    const uploads = new Map<string, Upload>()
    const binds = new Map<string, Bind>()
    /** Its own numbers, so that the worlds stay what they were without it. */
    const linking = random(seed + 2)
    const there = (): readonly Crate[] => crates.filter(({ isThere }) => isThere)
    const byId = (id: Value): Crate | undefined => crates.find((one) => one.id === id)

    /** An older one to point to, so nothing ever goes around. */
    const valueOf = (cell: Cell, no: number): Value => {
      if (cell !== 'inside') return pick(['a', 'b', 'c'])
      const older = there().filter((one) => one.no < no)
      return older.length === 0 ? null : pick(older).id
    }
    const sent = (values: Partial<Record<Cell, Value>>): JsonObject =>
      Object.fromEntries(
        Object.entries(values).map(([cell, value]) => [
          cell,
          cell === 'inside' && value !== null ? { id: value } : value,
        ]),
      )
    const open = (by: string | null): { crate: Crate; row: ImportRow; write: Write } => {
      const no = crates.length + 1
      const cells: Crate['cells'] = {
        ...{ words: pick(['a', null]), note: null, inside: valueOf('inside', no) },
        ...(by !== null && linking() < 0.5 ? { inside: RED } : {}),
      }
      const crate: Crate = {
        ...{ id: randomUUID(), no, cells, version: 1, isThere: true },
        log: [{ by, cell: 'opened' }],
      }
      const given = Object.fromEntries(
        Object.entries(cells).filter(([, value]) => value !== null && !isText(value)),
      )
      const texts = isText(cells.inside) ? { texts: { inside: RED } } : {}
      const write = { crate, old: null, now: { ...cells }, from: 1 }
      const row = fresh(no, { ...sent(given), packed: '2199-01-01' }, crate.id)
      return { crate, write, row: { ...row, ...texts } }
    }
    /** Null when it would change nothing. */
    const edit = (crate: Crate, by: string | null): { now: Write['now']; write: Write } | null => {
      const now: Partial<Record<Cell, Value>> = {}
      const old: Partial<Record<Cell, Value>> = {}
      for (const cell of CELLS) {
        // an upload never empties a cell, a person does
        const isEmptied = by === null && roll() < 0.3
        const value = !isEmptied && roll() < 0.5 ? valueOf(cell, crate.no) : null
        if ((value === null && !isEmptied) || value === crate.cells[cell]) continue
        ;[old[cell], now[cell]] = [crate.cells[cell], value]
        crate.cells[cell] = value
        crate.log.push({ by, cell })
      }
      if (Object.keys(now).length === 0) return null
      crate.version += 1
      return { now, write: { crate, old, now, from: crate.log.length } }
    }

    const upload = async (): Promise<void> => {
      const run = await up.open(boss)
      const one: Upload = { id: run, parts: [], isUndone: false }
      uploads.set(run, one)
      const parts = 1 + below(2)
      for (let part = 1; part <= parts; part += 1) {
        const rows: ImportRow[] = []
        const writes: Write[] = []
        const standing = there()
        for (const crate of standing.filter(() => roll() < 0.6)) {
          const { version } = crate
          const made = edit(crate, run)
          if (made === null) continue
          rows.push(next(crate.id, version, sent(made.now)))
          writes.push(made.write)
        }
        for (let i = below(2); i > 0 || rows.length === 0; i -= 1) {
          const { crate, row, write } = open(run)
          crates.push(crate)
          rows.push(row)
          writes.push(write)
        }
        const wrote = await up.send(boss, run, part, rows, { last: part === parts })
        expect(wrote).toMatchObject({ response: { refused: [], unchanged: [] } })
        one.parts.push(writes)
      }
    }
    const byHand = async (): Promise<void> => {
      if (roll() < 0.2 || there().length === 0) {
        const { crate, row } = open(null)
        crates.push(crate)
        if (row.op !== 'create') return
        const { id, type, values } = row
        await db.write(at, boss, opening([{ op: 'create', id, type, values }]))
        return
      }
      const crate = pick(there())
      const made = edit(crate, null)
      if (made !== null) await up.edit(boss, crate.id, sent(made.now))
    }

    /**
     * Links of an upload its own undoing left standing, as what they pointed to before is in the bin: the value is its
     * own and nobody else's, so it holds no record it opened.
     */
    const stuck = new Set<string>()
    /** Cells with the work of others over a later part: an earlier one does not take them back, whatever stands there. */
    const kept = new Set<string>()
    /** By hand, or by an upload that is not undone. */
    const isWork = (own: Upload, { by }: Entry): boolean =>
      by === null || (by !== own.id && (uploads.get(by) ?? binds.get(by))?.isUndone !== true)
    /** Of a record that was opened anything, of any other this cell. */
    const isTouched = (own: Upload, { crate, old, now, from }: Write, cell: Cell | null): boolean =>
      crate.log.slice(from).some((one) => (cell ?? one.cell) === one.cell && isWork(own, one)) ||
      (cell === null && old === null ? CELLS : [cell ?? 'words']).some(
        (name) =>
          !stuck.has(`${own.id} ${crate.id} ${name}`) && crate.cells[name] !== (now[name] ?? null),
      )

    /** `staying`: records of which something stays; one that a later part could not take back does not go either. */
    const undoPart = (own: Upload, writes: readonly Write[], staying: Set<Crate>): void => {
      for (const write of writes) {
        const cells = write.old === null ? [null] : (Object.keys(write.old) as Cell[])
        for (const cell of cells) {
          if (!isTouched(own, write, cell)) continue
          staying.add(write.crate)
          kept.add(`${own.id} ${write.crate.id} ${String(cell)}`)
        }
      }
      const going = new Set(
        writes.filter((one) => one.old === null && !staying.has(one.crate)).map((w) => w.crate),
      )
      const back = writes.flatMap((write) =>
        write.old === null || !write.crate.isThere
          ? []
          : (Object.entries(write.old) as [Cell, Value][])
              .filter(([cell]) => !kept.has(`${own.id} ${write.crate.id} ${cell}`))
              .filter(([cell, old]) => {
                const name = `${own.id} ${write.crate.id} ${cell}`
                const isLink = cell === 'inside' && old !== null && !isText(old)
                if (isLink && byId(old)?.isThere !== true) stuck.add(name)
                return !stuck.has(name)
              })
              .map(([cell, old]) => ({ crate: write.crate, cell, old })),
      )
      for (const { crate, cell, old } of back) {
        crate.cells[cell] = old
        crate.log.push({ by: own.id, cell })
      }
      for (const crate of new Set(back.map((one) => one.crate))) crate.version += 1
      for (;;) {
        const held = [...going].filter(({ id }) =>
          there().some((one) => one.cells.inside === id && !going.has(one)),
        )
        if (held.length === 0) break
        count('held by a link', held.length)
        for (const one of held) going.delete(one)
      }
      for (const one of going) {
        if (one.log.some(({ by }) => binds.has(by ?? '')))
          count('gone after a linking that is undone')
        one.isThere = false
        one.version += 1
      }
      count('gone', going.size)
      count('taken back', back.length)
    }
    const undo = async (own: Upload): Promise<void> => {
      const touched = new Set<Crate>()
      const isHeld = ({ crate, from }: Write): boolean =>
        crate.log.slice(from).some((one) => isWork(own, one))
      const held = new Set(
        own.parts
          .flat()
          .filter(isHeld)
          .map(({ crate }) => crate),
      )
      for (const writes of own.parts.toReversed()) undoPart(own, writes, touched)
      // told before it begins: every record once, whatever its parts did to it
      const checked = await up.check(boss, own.id)
      expect(checked).toMatchObject({
        response: { ok: true, next: null, changedSince: touched.size },
      })
      count('told to stay', touched.size)
      const left = [...touched].filter((one) => !held.has(one))
      count('only a value left by one that is undone', left.length)
      const undone = await up.undoAll(boss, own.id)
      expect(undone.every(({ outcome }) => outcome === 'undone')).toBe(true)
      own.isUndone = true
    }
    const isAsWorkedOut = async (said: string): Promise<void> => {
      const { rows } = await db.owner.query<{ from: string; to: string }>(
        `select from_id as "from", to_id as "to" from record_link
          where project_id = $1 and field = 'inside' and deleted_at is null`,
        [at.projectId],
      )
      const inside = new Map(rows.map(({ from, to }) => [from, to]))
      const textIn = (data: JsonObject): unknown =>
        (data['$text'] as JsonObject | undefined)?.['inside'] ?? null
      const now = (await up.crates()).map(({ id, data, deleted }) => [
        ...[id, deleted ? 'gone' : 'there', data['words'] ?? null, data['note'] ?? null],
        deleted ? null : (inside.get(id) ?? textIn(data)),
      ])
      const wanted = crates.map(({ id, isThere, cells }) => [
        ...[id, isThere ? 'there' : 'gone', cells.words, cells.note],
        isThere ? cells.inside : null,
      ])
      const sorted = (all: readonly unknown[][]): unknown =>
        all.toSorted((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1))
      expect(sorted(now), said).toEqual(sorted(wanted))
    }

    /** Somebody else, or the one who uploads, says that a day is right: nobody's work, whatever is undone afterwards. */
    const beside = random(seed + 1)
    const approve = async (): Promise<void> => {
      const crate = there()[Math.floor(beside() * there().length)]
      if (crate === undefined) return
      const { id, version } = crate
      const approves = { rule: AHEAD, path: 'packed', approved: beside() < 0.7 }
      const row = { op: 'update', type: 'crate', id, version, changes: {}, approves } as const
      const wrote = writtenOf(await db.write(at, beside() < 0.5 ? boss : other, opening([row])))
      expect(wrote.refused).toEqual([])
      crate.version += wrote.written.length
      count('approved', wrote.written.length)
    }

    /** Texts of some records are linked at once, or the last of it is taken back, or brought back by the same way. */
    const link = async (): Promise<void> => {
      const from = <T>(all: readonly T[]): T | undefined => all[Math.floor(linking() * all.length)]
      const one = linking() < 0.6 ? from([...binds.values()]) : undefined
      if (one !== undefined) {
        const undid = await db.write(at, boss, undoing(one.last))
        // all its records are in the bin: nobody is told of it any more
        if (undid.outcome === 'not_found' && ![...one.on.keys()].some(({ isThere }) => isThere))
          return
        if (undid.outcome !== 'reverted') throw new Error(undid.outcome)
        // which records an ordinary undoing passes over is asked elsewhere (undo-by-hand.ts); here what follows from it
        const now = new Map((await up.crates()).map(({ id, version }) => [id, version]))
        const on = [...one.on].filter(([{ id, version }]) => (now.get(id) ?? 0) > version)
        expect(undid.records).toBe(on.length)
        const passed = one.on.size - on.length
        if (undid.operationId === null) return
        one.last = undid.operationId
        one.on = new Map(on.map(([crate]) => [crate, crate.cells.inside]))
        one.isUndone = !one.isUndone
        for (const [crate, before] of on) {
          crate.cells.inside = before
          crate.log.push({ by: one.id, cell: 'inside' })
          crate.version += 1
        }
        count(one.isUndone ? 'linking undone' : 'linked again', on.length)
        count('passed over', passed)
        return
      }
      const red = there().filter(({ cells }) => isText(cells.inside))
      const to = from(there().filter(({ no }) => red.some((crate) => crate.no > no)))
      if (to === undefined) return
      const on = red.filter(({ no }) => no > to.no && linking() < 0.7)
      if (on.length === 0) return
      const bound = await db.write(at, linking() < 0.5 ? boss : other, (tx, writer) =>
        bindTexts(tx, writer, {
          ...{ type: 'crate', path: 'inside', text: RED, party: null, requestId: randomUUID() },
          ...{ person: writer.userId, target: { id: to.id, version: to.version } },
          items: on.map(({ id, version }) => ({ id, version })),
        }),
      )
      expect(bound).toMatchObject({ outcome: 'bound', written: on.length, skipped: [] })
      const id = bound.outcome === 'bound' ? (bound.operationId ?? '') : ''
      for (const crate of on) {
        crate.cells.inside = to.id
        crate.log.push({ by: id, cell: 'inside' })
        crate.version += 1
      }
      binds.set(id, { id, on: new Map(on.map((crate) => [crate, RED])), last: id, isUndone: false })
      count('linked at once', on.length)
    }

    for (let step = 0; step < STEPS; step += 1) {
      const standing = [...uploads.values()].filter(({ isUndone }) => !isUndone)
      const what = roll()
      if (standing.length === 0 || what < 0.45) await upload()
      else if (what < 0.55) await byHand()
      // mostly the last one, as people do it
      else await undo(roll() < 0.5 ? (standing.at(-1) ?? pick(standing)) : pick(standing))
      if (beside() < 0.3) await approve()
      if (linking() < 0.8) await link()
      await isAsWorkedOut(`step ${String(step)}`)
    }
    expect(await brokenAfter(db, at)).toEqual([])
  })

  it('and the worlds had all of it', () => {
    const all = ['gone', 'taken back', 'told to stay', 'held by a link', 'approved']
    const ofLinks = ['linked at once', 'linking undone', 'linked again', 'passed over']
    const freed = 'gone after a linking that is undone'
    for (const what of [...all, ...ofLinks, freed, 'only a value left by one that is undone'])
      expect(seen.get(what) ?? 0, what).toBeGreaterThan(0)
  })
})
