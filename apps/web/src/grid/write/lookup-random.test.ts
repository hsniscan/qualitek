import { describe, expect, it } from 'vitest'
import type { ErrorCode } from '../../api/contract.ts'
import { DIRECTORY, NAMED, namedRig, type NamedRig } from './test-names.ts'
import { failure } from './test-writes.ts'

// Names typed in any order beside each other, with answers that come late or not at all, somebody else at the
// same rows and a page that is loaded again: a part is only ever written on a drawing it was typed for, and no
// text is lost without a word (decision 0024, section 3).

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
const idOf = (name: string): string | undefined =>
  DIRECTORY.drawing.find((one) => one.name === name)?.id
const nameOf = (id: string | null | undefined): string | undefined =>
  DIRECTORY.part.find((one) => one.id === id)?.name

interface Typed {
  readonly record: string
  readonly spot: 'drawing' | 'part'
  readonly text: string
  /** Commits before it. */
  readonly since: number
  /** It stood there when it was typed: nothing is to be written, unless something else was in between. */
  readonly stood: boolean
  /** By the person; it may have been written before. */
  isGivenUp?: true
  /** Drawings it may be written on; more join when one is typed beside it later. */
  readonly grounds: Set<string>
}

/** The drawing the row shows to this person: what they typed there, or what was read. */
function shownDrawing({ store, records }: NamedRig, record: string): string | null {
  const typed = store.seen().cellAt(record, NAMED.drawing)
  return typed === undefined
    ? (records.get(record)?.fields.drawing ?? null)
    : (idOf(typed.text) ?? 'none there is')
}

async function play(seed: number): Promise<number> {
  const roll = dice(seed)
  let page = await namedRig({ drawing: 'd1', part: roll(2) === 0 ? null : 'p11' })
  const typed: Typed[] = []
  const last = (record: string, spot: Typed['spot']): Typed | undefined =>
    typed.findLast((one) => one.record === record && one.spot === spot)
  const allow = (record: string, ground: string | null): void => {
    if (ground !== null) last(record, 'part')?.grounds.add(ground)
  }
  const stood = (record: string, spot: Typed['spot'], text: string): boolean => {
    const names: readonly { readonly id: string; readonly name: string }[] = DIRECTORY[spot]
    const now = page.records.get(record)?.fields[spot]
    return names.find(({ id }) => id === now)?.name === text
  }
  const steps: readonly (() => Promise<void> | void)[] = [
    () => {
      const [record, text] = [pick(RECORDS, roll), pick(DRAWINGS, roll)]
      typed.push({
        ...{ record, spot: 'drawing', text, since: page.commits.length, grounds: new Set() },
        stood: stood(record, 'drawing', text),
      })
      page.name(record, 'drawing', text)
      allow(record, idOf(text) ?? null)
    },
    () => {
      const [record, text] = [pick(RECORDS, roll), pick(PARTS, roll)]
      const ground = shownDrawing(page, record)
      const grounds = new Set(ground === null ? [] : [ground])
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
  for (let step = 0; step < 40; step += 1) await pick(steps, roll)()
  page.store.wake()
  await page.answerAll()
  await page.clock.pass(60 * SECOND)
  await page.answerAll()

  const { commits, store } = page
  commits.forEach(({ record, changes, fields }, at) => {
    const { part } = changes as { readonly part?: { readonly id: string } | null }
    if (part == null) return
    const meant = typed.filter(
      (one) =>
        one.record === record &&
        one.spot === 'part' &&
        one.since <= at &&
        one.text === nameOf(part.id) &&
        one.grounds.has(fields.drawing ?? ''),
    )
    expect([seed, at, record, part.id, meant.length > 0]).toEqual([seed, at, record, part.id, true])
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
      const names: readonly { readonly id: string; readonly name: string }[] = DIRECTORY[spot]
      const nameNow = names.find(({ id }) => id === fields[spot])?.name
      const wasWritten = commits.slice(one.since).some((commit) => {
        const { [spot]: to } = commit.changes as Partial<Record<string, { readonly id: string }>>
        return commit.record === record && names.find(({ id }) => id === to?.id)?.name === one.text
      })
      expect([
        seed,
        record,
        spot,
        one.text,
        isKept || wasWritten || one.stood || nameNow === one.text,
      ]).toEqual([...[seed, record, spot, one.text, true]])
    }
  }
  return commits.length
}

describe('names in any order', () => {
  it.each(Array.from({ length: 20 }, (_, i) => i))('round %i', async (round) => {
    let written = 0
    for (let i = 0; i < 25; i += 1) written += await play(round * 25 + i)
    expect(written).toBeGreaterThan(10)
  })
})
