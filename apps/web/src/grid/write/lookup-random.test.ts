import { describe, expect, it } from 'vitest'
import type { ErrorCode } from '../../api/contract.ts'
import { DIRECTORY, NAMED, NAMED_VIEW, namedRig, type NamedRig } from './test-names.ts'
import { failure } from './test-writes.ts'
import { isSameText } from './openings.ts'
import type { Linking } from './sought.ts'

// Names typed in any order beside each other, with answers that come late or not at all, somebody else at the
// same rows and a page that is loaded again: a part is only ever written on a drawing it was typed for, and no
// text is lost without a word (decision 0024, section 3). A number no record has is opened by this person or by
// somebody else, or the one that is there is taken for all that wait (section 10.5): none of that writes a part on a
// drawing it was not typed for, nor on one that somebody else has put there.

const SECOND = 1000
const RECORDS = ['r1', 'r2'] as const
const DRAWINGS = ['DR-1', 'DR-2', 'DR-3', 'DR-9'] as const
const PARTS = ['P-01', 'P-02', 'P-03', 'P-9'] as const
const LOST: readonly ErrorCode[] = ['network_error', 'service_busy', 'internal_error']

/** The same numbers for the same seed. */
function dice(seed: number): (sides: number) => number {
  let state = seed + 1
  return (sides) => {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9
    const mixed = Math.imul(state ^ (state >>> 13), 0x297a2d39)
    return ((mixed ^ (mixed >>> 16)) >>> 0) % sides
  }
}
const pick = <T>(all: readonly T[], roll: (sides: number) => number): T => {
  const one = all[roll(all.length)]
  if (one === undefined) throw new Error('nothing to choose from')
  return one
}
type Numbered = 'drawing' | 'part'
type Known = readonly { readonly id: string; readonly name: string; readonly on?: string }[]
const allIn = ({ added }: Pick<NamedRig, 'added'>, field: Numbered): Known => [
  ...DIRECTORY[field],
  ...(added.get(field) ?? []),
]
const idOf = (page: NamedRig, name: string): string | undefined =>
  allIn(page, 'drawing').find((one) => one.name === name)?.id

interface Typed {
  readonly record: string
  readonly spot: 'drawing' | 'part'
  readonly text: string
  /** Commits before it. */
  readonly since: number
  /** It stood there when it was typed: nothing is to be written, unless something else was in between. */
  stood: boolean
  /** By the person; it may have been written before. */
  isGivenUp?: true
  /** Drawings it may be written on; more join when one is typed beside it later. */
  readonly grounds: Set<string>
}

/** The drawing the row shows to this person: what they typed there, or what was read. */
function shownDrawing(page: NamedRig, record: string): string | null {
  const { store, records } = page
  const typed = store.seen().cellAt(record, NAMED.drawing)
  if (typed === undefined) return records.get(record)?.fields.drawing ?? null
  return idOf(page, typed.shown ?? typed.text) ?? `DR ${typed.text}`
}
/** What the person has said a number means that no record had. */
interface Meant {
  readonly spot: Numbered
  readonly text: string
  readonly ground: string | undefined
  readonly id: string
}

async function play(seed: number): Promise<number> {
  const roll = dice(seed)
  let page = await namedRig({ drawing: 'd1', part: roll(2) === 0 ? null : 'p11' })
  const typed: Typed[] = []
  const meant: Meant[] = []
  let opened = 0
  /** What has stood in a cell at any time. */
  const stoodThere = new Set<string>()
  const has = (record: string, spot: Numbered, id: string): boolean =>
    stoodThere.has(`${record} ${spot} ${id}`)
  const look = (): void => {
    for (const record of RECORDS)
      for (const spot of ['drawing', 'part'] as const)
        stoodThere.add(`${record} ${spot} ${String(page.records.get(record)?.fields[spot])}`)
  }
  look()
  const last = (record: string, spot: Typed['spot']): Typed | undefined =>
    typed.findLast((one) => one.record === record && one.spot === spot)
  const allow = (record: string, ground: string | null): void => {
    if (ground !== null) last(record, 'part')?.grounds.add(ground)
  }
  const stood = (record: string, spot: Typed['spot'], text: string): boolean => {
    const names = allIn(page, spot)
    const now = page.records.get(record)?.fields[spot]
    return names.find(({ id }) => id === now)?.name === text
  }
  /** A number that is asked about under the table. */
  const asked = (): (Omit<Meant, 'id'> & { readonly beside: object }) | null => {
    const found = page.store
      .seen()
      .problems.flatMap(({ cells }) => cells.filter(({ notFound }) => notFound?.isStill === true))
    if (found.length === 0) return null
    const { spot, text, notFound } = pick(found, roll)
    if (spot.field !== 'drawing' && spot.field !== 'part') return null
    const { beside = {} } = notFound ?? {}
    return { spot: spot.field, text, beside, ground: beside['drawing'] }
  }
  const seek = (
    { spot, text, beside }: NonNullable<ReturnType<typeof asked>>,
    how: Linking['how'],
    chosen?: { readonly id: string; readonly name: string },
  ): void => {
    page.store.seek(
      {
        ...{ type: 'thing', spot: NAMED[spot], beside: beside as Record<string, string> },
        isSame: (other) => isSameText(other, text),
        ...(chosen === undefined ? {} : { chosen }),
      },
      { view: NAMED_VIEW.id, how, number: text, label: {}, unused: [] },
    )
  }
  /** The drawing a name of that number would be of, once there is one. */
  const open = ({ spot, text, ground }: Omit<Meant, 'id'>): string => {
    opened += 1
    const id = `${spot} ${String(opened)}`
    page.there(spot, { id, name: text, ...(ground === undefined ? {} : { on: ground }) })
    if (spot === 'drawing')
      for (const one of typed) if (one.grounds.has(`DR ${text}`)) one.grounds.add(id)
    return id
  }
  const steps: readonly (() => Promise<void> | void)[] = [
    () => {
      const one = asked()
      if (one === null) return
      const id = open(one)
      page.store.added({
        ...{ record: id, operation: `op ${id}`, name: one.text, view: NAMED_VIEW.id },
        of: { type: one.spot, label: {} },
      })
      seek(one, 'opened')
    },
    // Somebody else has opened it; whoever may not looks it up again.
    () => {
      const one = asked()
      if (one === null) return
      open(one)
      if (roll(2) === 0) seek(one, 'again')
    },
    // The window was closed, and nobody knows whether anything was opened.
    () => {
      const one = asked()
      if (one !== null) seek(one, 'again')
    },
    () => {
      const one = asked()
      if (one === null) return
      const all = allIn(page, one.spot).filter(({ on }) => on === one.ground)
      if (all.length === 0) return
      const chosen = pick(all, roll)
      meant.push({ ...one, id: chosen.id })
      if (one.spot === 'drawing')
        for (const other of typed)
          if (other.grounds.has(`DR ${one.text}`)) other.grounds.add(chosen.id)
      for (const other of typed)
        if (other.spot === one.spot && other.text === one.text)
          // The page may not have read yet that somebody else has changed it.
          other.stood ||= has(other.record, one.spot, chosen.id)
      seek(one, 'chosen', chosen)
    },
    () => {
      const [record, text] = [pick(RECORDS, roll), pick(DRAWINGS, roll)]
      typed.push({
        ...{ record, spot: 'drawing', text, since: page.commits.length, grounds: new Set() },
        stood: stood(record, 'drawing', text),
      })
      page.name(record, 'drawing', text)
      allow(record, idOf(page, text) ?? `DR ${text}`)
    },
    () => {
      const [record, text] = [pick(RECORDS, roll), pick(PARTS, roll)]
      const ground = shownDrawing(page, record)
      // A page that was loaded again has only the text of what was chosen.
      const over = page.store.seen().cellAt(record, NAMED.drawing)?.text
      const chosen = meant.filter((one) => one.spot === 'drawing' && one.text === over)
      const grounds = new Set([
        ...(ground === null ? [] : [ground]),
        ...chosen.map((one) => one.id),
      ])
      typed.push({
        ...{ record, spot: 'part', text, since: page.commits.length, grounds },
        stood: stood(record, 'part', text),
      })
      page.name(record, 'part', text)
    },
    () => page.names[roll(Math.max(1, page.names.length))]?.answer(),
    () => page.names.at(-1)?.answer(),
    () => page.writes.at(-1)?.answer(),
    () => page.writes[roll(Math.max(1, page.writes.length))]?.answer(),
    () => {
      const call = roll(2) === 0 ? page.names.at(-1) : page.writes.at(-1)
      return call?.answer(failure(pick(LOST, roll)))
    },
    () => page.clock.pass((1 + roll(16)) * SECOND),
    () => {
      page.byOther(
        pick(RECORDS, roll),
        roll(2) === 0 ? { note: 'x' } : { drawing: 'd2', part: null },
      )
    },
    () => {
      page.refresh()
    },
    async () => {
      page = await page.again()
      page.refresh()
    },
    () => {
      const problem = page.store.seen().problems[0]
      if (problem === undefined) return
      const { id, record, cells, trouble } = problem
      // Of two in one cell the older one is what they want after all.
      for (const { spot, text } of cells) {
        const now = typed.findLast((one) => one.record === record && one.spot === spot.field)
        if (now !== undefined && now.text !== text) now.isGivenUp = true
      }
      if (trouble?.code === 'link_mismatch' && roll(2) === 0) {
        page.store.emptyBeside(id, [NAMED.part])
        return
      }
      // What the person sees in the row now is what they say yes to.
      const isPart = cells.some(({ spot }) => spot.field === 'part')
      if (isPart) allow(record, page.records.get(record)?.fields.drawing ?? null)
      if (trouble?.asks !== undefined) page.store.insist(id)
      else if (roll(2) === 0) page.store.retry(id)
      else {
        // Given up: it is no text of theirs any more.
        for (const one of typed)
          if (one.record === record && cells.some(({ spot }) => spot.field === one.spot))
            one.isGivenUp = true
        page.store.drop(id)
      }
    },
  ]
  for (let step = 0; step < 40; step += 1) {
    await pick(steps, roll)()
    look()
  }
  page.store.wake()
  await page.answerAll()
  await page.clock.pass(60 * SECOND)
  await page.answerAll()

  const { commits, store } = page
  commits.forEach(({ record, changes, fields }, at) => {
    const { part } = changes as { readonly part?: { readonly id: string } | null }
    if (part == null) return
    const isMeant = (text: string): boolean =>
      allIn(page, 'part').some(({ id, name }) => id === part.id && name === text) ||
      meant.some((one) => one.spot === 'part' && one.text === text && one.id === part.id)
    const own = typed.filter(
      (one) =>
        one.record === record &&
        one.spot === 'part' &&
        one.since <= at &&
        isMeant(one.text) &&
        one.grounds.has(fields.drawing ?? ''),
    )
    expect([seed, at, record, part.id, own.length > 0]).toEqual([seed, at, record, part.id, true])
  })
  for (const record of RECORDS) {
    for (const spot of ['drawing', 'part'] as const) {
      const one = last(record, spot)
      if (one === undefined || one.isGivenUp === true) continue
      const cell = store.seen().cellAt(record, NAMED[spot])
      const isKept =
        cell?.text === one.text ||
        store
          .seen()
          .problems.some(
            (problem) =>
              problem.record === record &&
              problem.cells.some((other) => other.spot.field === spot && other.text === one.text),
          )
      const { fields = {} } = page.records.get(record) ?? {}
      const names = allIn(page, spot)
      const isThis = (id: string | null | undefined): boolean =>
        names.find((other) => other.id === id)?.name === one.text ||
        meant.some((other) => other.spot === spot && other.text === one.text && other.id === id)
      const wasWritten = commits.slice(one.since).some((commit) => {
        const { [spot]: to } = commit.changes as Partial<Record<string, { readonly id: string }>>
        return commit.record === record && isThis(to?.id)
      })
      expect([
        seed,
        record,
        spot,
        one.text,
        isKept || wasWritten || one.stood || isThis(fields[spot]),
      ]).toEqual([...[seed, record, spot, one.text, true]])
    }
  }
  return commits.length
}

/** Of a longer run: `ROUNDS=400`. */
const ROUNDS = Number(process.env['ROUNDS'] ?? 20)

describe('names in any order', () => {
  it.each(Array.from({ length: ROUNDS }, (_, i) => i))('round %i', async (round) => {
    let written = 0
    for (let i = 0; i < 25; i += 1) written += await play(round * 25 + i)
    expect(written).toBeGreaterThan(5)
  })
})
