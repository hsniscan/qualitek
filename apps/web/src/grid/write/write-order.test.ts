import { describe, expect, it } from 'vitest'
import {
  isPress,
  outcomeOf,
  type Act,
  type Outcome,
  type Rule,
  type Start,
  type Value,
} from './test-order.ts'
import type { SpotName } from './test-writes.ts'

// Decision 0030, 4a: what waits in the queue comes to what it would have come to, had each thing been saved at once when
// it was typed; or the person is told. A rule goes by the order: it fills in a cell that was emptied before the size,
// and leaves alone what was typed there. So every short row of things a person may do is done twice, once with an
// answer after each and once while the first is on its way, and the two are compared.

const type = (spot: SpotName, value: Value): Act => ({ is: 'type', spot, value })
/** In the beginning the size is 1, and M1 is what a rule makes of that. */
const ACTS = {
  'size 4': type('size', '4'),
  'size 1': type('size', '1'),
  'no size': type('size', null),
  'no material': type('material', null),
  mine: type('material', 'mine'),
  M1: type('material', 'M1'),
  heat: type('heat', 'H1'),
  window: { is: 'window', cells: { size: '6', heat: 'H6' } },
  undo: { is: 'undo' },
  redo: { is: 'redo' },
  answer: { is: 'answer' },
} as const satisfies Record<string, Act>
type Name = keyof typeof ACTS
const NAMES = Object.keys(ACTS) as readonly Name[]

const RULES: readonly (readonly [string, Rule])[] = [
  ['also of no size', (size) => `M${size ?? ''}`],
  ['of a size', (size) => (size === null ? undefined : `M${size}`)],
]
const MATERIALS: readonly (readonly [string, Start['saved']])[] = [
  ['of the rule', []],
  ['emptied', [['material', null]]],
  ['typed', [['material', 'own']]],
]
type First = Omit<Start, 'rule'>
const FIRST: readonly (readonly [string, First])[] = [
  ['a change in a window is on its way', { saved: [], first: ACTS.window }],
  ['a write is on its way', { saved: [], first: type('day', 'D1') }],
  ['an undoing is on its way', { saved: [['day', 'D1']], first: { is: 'undo' } }],
  [
    'an undoing is on its way, and will fall',
    { saved: [['day', 'D1']], theirs: { day: 'theirs' }, first: { is: 'undo' } },
  ],
]
const startsOf = ({ saved, ...first }: First): readonly Start[] =>
  RULES.flatMap(([, rule]) =>
    MATERIALS.map(([, material]) => ({
      ...{ ...first, rule },
      saved: [['size', '1'], ...material, ...saved] as const,
    })),
  )

/**
 * What the person may have done instead, to the same end. Typed over before it was sent, two values are one step
 * (decision 0029, section 1). And what was typed though it stood there is a step until it is known to change nothing:
 * a press until then is for that one, and one more is for what lies under it. `idle`: which of them changed nothing.
 */
function insteadOf(acts: readonly Act[], { idle }: Outcome): readonly (readonly Act[])[] {
  return acts.flatMap((one, at) => {
    if (one.is !== 'type') return []
    const next = acts.findIndex(({ is }, later) => later > at && is === 'type')
    const over = acts[next]
    const isSent = acts.slice(at, next).some(({ is }) => is === 'window')
    const isOver = !isSent && over?.is === 'type' && over.spot === one.spot
    const after = (is: 'undo' | 'redo', from: number): readonly number[] =>
      acts.flatMap((other, later) => (later > from && other.is === is ? [later] : []))
    // It may have been undone, and also done again.
    const presses = after('undo', at).flatMap((undo) => [
      [undo],
      ...after('redo', undo).map((redo) => [undo, redo]),
    ])
    return [
      ...(isOver ? [acts.with(at, over).toSpliced(next, 1)] : []),
      ...(idle.includes(at) ? presses : []).map((gone) =>
        acts.filter((_, other) => other !== at && !gone.includes(other)),
      ),
    ]
  })
}
/** Also when there was nothing to be done again by then, and it was said so: whatever is typed ends that. */
async function isInOtherSteps(
  start: Start,
  acts: readonly Act[],
  queued: Outcome,
): Promise<boolean> {
  const atOnce = await outcomeOf(start, acts, { isInstant: true })
  if (atOnce.stands === queued.stands || queued.forNothing > atOnce.forNothing) return true
  for (const other of insteadOf(acts, atOnce))
    if (await isInOtherSteps(start, other, queued)) return true
  return false
}

/** Of what a rule has written they have typed the same: it is told apart only by its number. */
const read = ({ stands }: Outcome): string => stands.replace(' by rule', '')

/**
 * Decision 0030, 4a, the second of the two that are left: they type two values one right after the other where a rule
 * writes, and the second is what the rule has put there by its turn. The first is never sent, so nothing seems to have
 * changed: it stays the rule's, and goes with the size that is typed after it, though at once it would have stayed.
 */
async function isLost(start: Start, acts: readonly Act[], queued: Outcome): Promise<boolean> {
  if (acts.some(isPress)) return false
  for (const [at, one] of acts.entries()) {
    const [next, ...later] = acts.slice(at + 1)
    if (one.is !== 'type' || next?.is !== 'type') continue
    if (one.spot !== 'material' || next.spot !== 'material' || one.value === next.value) continue
    const isSize = (after: Act): boolean =>
      after.is === 'window' || (after.is === 'type' && after.spot === 'size')
    if (!later.some(isSize)) continue
    const before = await outcomeOf(start, acts.slice(0, at), { isInstant: true })
    const isOfRule = before.stands.endsWith(' by rule')
    if (!isOfRule || before.stands.split(' ')[1] !== next.value) continue
    const without = await outcomeOf(start, acts.toSpliced(at, 1), { isInstant: true })
    if (without.stands === queued.stands) return true
  }
  return false
}
/** All the rows of up to four in which it is so; with one more, or another, something else has gone wrong. */
const LOST_BEHIND_WINDOW: readonly string[] = ['1', '4'].flatMap((start) =>
  ['no material', 'mine'].flatMap((first) =>
    ['size 4', 'no size', 'window'].map((last) => `${start}: size 1, ${first}, M1, ${last}`),
  ),
)

type Way =
  | 'same'
  | 'told'
  | 'in other steps'
  | 'the same value of another'
  | 'LOST: typed by them, and changed by a rule without a word'
const LOST: Way = 'LOST: typed by them, and changed by a rule without a word'
/** How the two go together; null: something is otherwise, and nobody says so. */
async function compared(start: Start, done: readonly Act[]): Promise<Way | null> {
  const queued = await outcomeOf(start, done, { isInstant: false })
  // They were told that such a press does nothing: it is as if they had not pressed.
  const acts = done.filter((_, at) => !queued.tooEarly.includes(at))
  const atOnce = await outcomeOf(start, acts, { isInstant: true })
  expect(queued.isLastKept, 'what was typed last is there, or is asked about').toBe(true)
  expect(queued.misdrawn, 'what is drawn is what stands there').toEqual([])
  expect(queued.undone, 'undone one after the other, all is as it was').toBe(atOnce.undone)
  if (!acts.some(isPress)) {
    const cells = new Set(acts.flatMap((one) => (one.is === 'type' ? [one.spot] : [])))
    expect(queued.unsaved, 'each cell is counted once').toBeLessThanOrEqual(cells.size + 1)
    expect(queued.steps, 'no step that they have not made').toBeLessThanOrEqual(atOnce.steps)
    // While a window waits for its answer the first goes over the version of before, and is asked for again; and what is
    // typed as it is still shown is sent as well, for only the server knows whether it stands there.
    const all = [start.first, ...acts]
    const opened = all.findIndex(({ is }) => is === 'window')
    const more = opened === -1 ? 0 : all.length - opened
    if (start.first.is !== 'undo')
      expect(queued.requests, 'nothing is sent twice').toBeLessThanOrEqual(atOnce.requests + more)
  }
  if (queued.stands === atOnce.stands) return 'same'
  if (queued.isTold || queued.forNothing > atOnce.forNothing) return 'told'
  if (acts.some(isPress) && (await isInOtherSteps(start, acts, queued))) return 'in other steps'
  if (read(queued) === read(atOnce)) return 'the same value of another'
  return (await isLost(start, acts, queued)) ? LOST : null
}

function* rowsOf(length: number, names: readonly Name[]): Generator<readonly Name[]> {
  if (length === 0) {
    yield []
    return
  }
  for (const before of rowsOf(length - 1, names)) for (const name of names) yield [...before, name]
}

/** All of them, and longer: ORDER_LENGTH=4 takes some minutes. */
const LONG = Number(process.env['ORDER_LENGTH'] ?? 0)
const SHORT: readonly Name[] = NAMES.filter((name) => name !== 'heat' && name !== 'redo')

describe('what waits comes to what it would have come to at once', () => {
  it.each(FIRST)(
    'every short row of things to do, while %s',
    async (_name, first) => {
      const counts = new Map<Way, number>()
      let lost: readonly string[] = []
      const starts = startsOf(first)
      for (const [at, start] of starts.entries()) {
        const lengths =
          LONG === 0
            ? [1, 2, ...(at < 2 ? [3] : [])]
            : Array.from({ length: LONG }, (_, i) => i + 1)
        for (const length of lengths)
          for (const names of rowsOf(length, LONG === 0 && length > 2 ? SHORT : NAMES)) {
            const place = `${String(at)}: ${names.join(', ')}`
            const acts = names.map((name) => ACTS[name])
            const way = await compared(start, acts).catch((error: unknown) => {
              throw new Error(place, { cause: error })
            })
            expect(way, `${place}: otherwise than at once, and nobody is told`).not.toBeNull()
            // Only somebody else in between is a reason to ask.
            if (way === LOST) lost = [...lost, place]
            else if (!acts.some(isPress) && start.theirs === undefined)
              expect(['same', 'the same value of another'], place).toContain(way)
            if (way !== null) counts.set(way, (counts.get(way) ?? 0) + 1)
          }
      }
      expect(counts.get('same') ?? 0).toBeGreaterThan(1000)
      const isWindow = first.first.is === 'window'
      if (LONG <= 4)
        expect(lost.toSorted()).toEqual(LONG === 4 && isWindow ? LOST_BEHIND_WINDOW.toSorted() : [])
    },
    3_600_000,
  )
})
