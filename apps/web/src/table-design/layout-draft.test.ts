import { describe, expect, it } from 'vitest'
import type { TableLayout } from '../api/views-client.ts'
import { AS_DEFINED, type Arrangement } from '../grid/columns/arrangement.ts'
import type { GridColumn } from '../grid/types.ts'
import {
  blocksIn,
  carriedDraft,
  draftAfter,
  draftOf,
  headingOf,
  isBesideGroup,
  isOtherLayout,
  layoutAfter,
  mineDraft,
  movedPaths,
  movesIn,
  readyDraft,
  withShown,
  type LayoutAct,
  type LayoutDraft,
} from './layout-draft.ts'
import { layoutOf } from './test-design.ts'

// What somebody arranges for everybody before it is asked for (decision 0031, 6b-6, K39 and K43). Of a garden, which the
// program has never heard of.

const column = (path: string, more: Partial<GridColumn> = {}): GridColumn => ({
  ...{ path, label: { tr: path }, name: { tr: path }, type: 'text' },
  ...more,
})
const under = (id: string, ...paths: readonly string[]): readonly GridColumn[] =>
  paths.map((path) => column(`${id}.${path}`, { top: { id, label: { tr: id } } }))
const TREES: readonly GridColumn[] = [
  column('no', { frozen: true }),
  column('kind'),
  ...under('cut', 'day', 'by', 'why'),
  column('height'),
  column('owner'),
  ...under('water', 'day', 'by'),
]
/** No new tree without an owner. */
const LAYOUT = layoutOf(TREES, ['no', 'owner'])
const START = draftOf(LAYOUT)
const never = (): never => {
  throw new Error('their own screen was asked for')
}
const after = (act: LayoutAct, draft = START, layout = LAYOUT): LayoutDraft => {
  const next = draftAfter(layout, draft, act, never)
  if (next === null) throw new Error('refused')
  return next.draft
}
const move = (block: string, at: number, draft = START, inside?: string): LayoutDraft =>
  after(
    { is: 'move', place: { block, ...(inside === undefined ? {} : { column: inside }) }, at },
    draft,
  )
const ids = (draft: LayoutDraft, layout = LAYOUT): readonly string[] =>
  blocksIn(layout, draft).map(({ id }) => id)
const movedOf = (draft: LayoutDraft, layout = LAYOUT): readonly (readonly string[])[] => {
  const { blocks, columns } = movesIn(layout, draft)
  return [[...blocks], [...columns]]
}
const [CUT, WATER] = ['cut.day', 'water.day']

describe('the order of the columns for everybody', () => {
  it('begins as everybody has it, without those that stay at the left', () => {
    expect(START.order).toEqual(LAYOUT.ready.slice(1))
    expect(START.hidden).toEqual([])
    expect(ids(START)).toEqual(['kind', CUT, 'height', 'owner', WATER])
    expect(movedOf(START)).toEqual([[], []])
  })

  it('of two that changed places the one they took hold of counts as moved', () => {
    const up = move('owner', 2)
    const down = move('height', 3)
    expect(up.order).toEqual(down.order)
    expect([movedOf(up), movedOf(down)]).toEqual([
      [['owner'], []],
      [['height'], []],
    ])
    // also inside a heading, and when something was hidden after it
    const inside = move(CUT, 1, START, 'cut.by')
    expect(movedOf(move(CUT, 0, START, 'cut.by'))).toEqual([[], ['cut.by']])
    expect(movedOf(inside)).toEqual([[], []])
    expect(movedOf(after({ is: 'show', paths: ['kind'], isShown: false }, up))).toEqual([
      ...[['owner'], []],
    ])
    // the arrangement they begin with again says nothing of it
    expect(after({ is: 'ready' }, up).taken).toBeUndefined()
  })

  it('a column goes to another place, and only that one counts as moved', () => {
    const first = move('height', 0)
    expect(ids(first)).toEqual(['height', 'kind', CUT, 'owner', WATER])
    expect(movedOf(first)).toEqual([['height'], []])
    const last = move('kind', 4)
    expect(ids(last)).toEqual([CUT, 'height', 'owner', WATER, 'kind'])
    expect(movedOf(last)).toEqual([['kind'], []])
    // And back again: nothing was moved.
    const back = move('kind', 0, last)
    expect(back).toMatchObject(START)
    expect(movedOf(back)).toEqual([[], []])
  })

  it('of a heading that was moved every column stands elsewhere', () => {
    expect(movedPaths(LAYOUT, move(WATER, 0))).toEqual(['water.day', 'water.by'])
    expect(movedPaths(LAYOUT, move(CUT, 0, START, 'cut.by'))).toEqual(['cut.by'])
    expect(movedPaths(LAYOUT, START)).toEqual([])
  })

  it('two blocks that stand apart under one heading say what is in them', () => {
    const [cut, more] = [under('cut', 'day', 'by'), under('cut', 'why', 'how')]
    const split = layoutOf([...cut, column('height'), ...more, column('owner')], [])
    const blocks = blocksIn(split, draftOf(split))
    const names = (all: typeof blocks): readonly string[] =>
      all
        .filter(({ columns }) => columns.length > 1)
        .map((block) => headingOf(block, all, (label) => label['tr'] ?? ''))
    expect(names(blocks)).toEqual(['cut, cut.day, cut.by', 'cut, cut.why, cut.how'])
    // one alone has its heading, also beside a single column of the same
    expect(names(blocks.slice(0, 2))).toEqual(['cut'])
    const alone = layoutOf([...cut, column('height'), ...more.slice(0, 1)], [])
    expect(names(blocksIn(alone, draftOf(alone)))).toEqual(['cut'])
  })

  it('a heading takes its columns along, and none of them leaves it', () => {
    const whole = move(WATER, 1)
    expect(whole.order).toEqual([
      ...['kind', 'water.day', 'water.by', 'cut.day', 'cut.by', 'cut.why', 'height', 'owner'],
    ])
    expect(movedOf(whole)).toEqual([[WATER], []])
    const inside = move(CUT, 0, START, 'cut.why')
    expect(inside.order.slice(1, 4)).toEqual(['cut.why', 'cut.day', 'cut.by'])
    // It is known by the same name wherever its first column stands by now.
    expect(ids(inside)).toEqual(ids(START))
    expect(movedOf(inside)).toEqual([[], ['cut.why']])
  })

  it('knows whether what a row was put beside is a heading', () => {
    const next = move('owner', 2)
    expect(isBesideGroup(LAYOUT, next, 'owner')).toBe(true)
    expect(isBesideGroup(LAYOUT, next, CUT)).toBe(false)
    expect(isBesideGroup(LAYOUT, next, 'kind')).toBe(false)
  })

  it('what is not there is not moved', () => {
    expect(move('gone', 0)).toEqual(START)
    expect(move(CUT, 0, START, 'gone')).toEqual(START)
  })

  it('no heading breaks in two and no column is lost, whatever is moved', () => {
    let seed = 7
    const next = (n: number): number => {
      seed = (seed * 48271) % 2147483647
      return seed % n
    }
    let draft = START
    for (let round = 0; round < 300; round += 1) {
      const blocks = blocksIn(LAYOUT, draft)
      const block = blocks[next(blocks.length)]
      const inside = block?.columns[next(block.columns.length)]
      const isInside = next(3) === 0 && inside !== undefined
      draft = isInside
        ? move(block?.id ?? '', next(block?.columns.length ?? 1), draft, inside.path)
        : move(block?.id ?? '', next(blocks.length), draft)
      expect(draft.order.toSorted()).toEqual(START.order.toSorted())
      const tops = draft.order.map((path) => path.split('.')[0])
      expect(tops.filter((top, at) => top !== tops[at - 1])).toHaveLength(5)
    }
  })
})

describe('what starts hidden for everybody', () => {
  const hide = (paths: readonly string[], draft = START): LayoutDraft | null =>
    withShown(LAYOUT, draft, paths, false)

  it('is said in the order of the columns, whichever was hidden first', () => {
    const one = hide(['kind'], hide(['height']) ?? START)
    expect(one?.hidden).toEqual(['kind', 'height'])
    expect(one && withShown(LAYOUT, one, ['kind'], true)?.hidden).toEqual(['height'])
  })

  it('is never what a new record needs, also with others under one heading (K39)', () => {
    expect(hide(['owner'])).toEqual(START)
    const layout = layoutOf(TREES, ['cut.by'])
    const draft = withShown(layout, draftOf(layout), ['cut.day', 'cut.by', 'cut.why'], false)
    expect(draft?.hidden).toEqual(['cut.day', 'cut.why'])
  })

  it('is never all of the table (K39)', () => {
    const loose = layoutOf([column('a'), column('b')])
    const one = withShown(loose, draftOf(loose), ['a'], false)
    expect(one?.hidden).toEqual(['a'])
    expect(one && withShown(loose, one, ['b'], false)).toBeNull()
    // With one that stays at the left there is a table left.
    const held = layoutOf([column('no', { frozen: true }), column('b')])
    expect(withShown(held, draftOf(held), ['b'], false)?.hidden).toEqual(['b'])
  })
})

describe('the ready arrangement', () => {
  it('is the order the table was made in, and hides nothing (K37)', () => {
    const [no, ...rest] = LAYOUT.columns
    const layout: TableLayout = {
      ...LAYOUT,
      columns: [...(no === undefined ? [] : [no]), ...rest.toReversed()],
      hidden: ['kind'],
    }
    expect(draftOf(layout).order).not.toEqual(START.order)
    expect(readyDraft(layout)).toEqual({ order: LAYOUT.ready.slice(1), hidden: [] })
    expect(after({ is: 'ready' }, draftOf(layout), layout)).toEqual(readyDraft(layout))
  })
})

describe('the arrangement of their own screen', () => {
  const mine = (
    arrangement: Partial<Arrangement>,
    draft = START,
    columns = TREES,
  ): ReturnType<typeof mineDraft> =>
    mineDraft(LAYOUT, draft, { columns, arrangement: { ...AS_DEFINED, ...arrangement } })

  it('takes its order and what is hidden there, whatever stood in the draft', () => {
    const order = [
      'height',
      'cut.why',
      'cut.day',
      'cut.by',
      'kind',
      'owner',
      'water.day',
      'water.by',
    ]
    const { draft, opened } = mine({ order, hidden: ['kind', 'water.by'] }, move(WATER, 0))
    expect(draft).toEqual({ order, hidden: ['kind', 'water.by'] })
    expect(opened).toEqual([])
  })

  it('leaves what a new record needs in sight, and says so', () => {
    const { draft, opened } = mine({ hidden: ['kind', 'owner'] })
    expect(draft.hidden).toEqual(['kind'])
    expect(opened.map(({ path }) => path)).toEqual(['owner'])
  })

  it('a column that is closed to their role keeps its place and its box', () => {
    const seen = TREES.filter(({ path }) => path !== 'height' && path !== 'cut.by')
    const begun = withShown(LAYOUT, START, ['height'], false) ?? START
    const { draft } = mine({ order: ['owner', 'water.day', 'water.by', 'kind'] }, begun, seen)
    expect(draft.hidden).toEqual(['height'])
    // Only what they have moved themselves counts as moved.
    const [blocks, columns] = movedOf(draft)
    expect(blocks).not.toContain('height')
    expect(columns).toEqual([])
    expect(draft.order.filter((path) => path !== 'height' && path !== 'cut.by')).toEqual([
      ...['owner', 'water.day', 'water.by', 'kind', 'cut.day', 'cut.why'],
    ])
    expect(draft.order.indexOf('cut.by')).toBe(draft.order.indexOf('cut.day') + 1)
  })

  it('a table in which they see nothing takes nothing away', () => {
    const loose = layoutOf([column('a'), column('b')])
    const all = { columns: [column('a'), column('b')] }
    const { draft } = mineDraft(loose, draftOf(loose), {
      ...all,
      arrangement: { ...AS_DEFINED, hidden: ['a', 'b'] },
    })
    expect(draft.hidden).toEqual([])
  })
})

describe('the table becomes another one under what they have arranged', () => {
  const begun = withShown(LAYOUT, move('height', 0), ['kind'], false) ?? START
  const with_ = (columns: readonly GridColumn[], hidden: readonly string[] = []): TableLayout => ({
    ...layoutOf(columns, ['no', 'owner']),
    hidden: [...hidden],
  })

  it('a new column goes where everybody has it, one that is gone goes, and the rest stays', () => {
    const now = with_([
      ...TREES.filter(({ path }) => path !== 'cut.by').slice(0, 4),
      column('paint'),
      ...TREES.slice(5),
    ])
    expect(isOtherLayout(LAYOUT, now)).toBe(true)
    const next = carriedDraft(LAYOUT, now, begun)
    expect(ids(next, now)).toEqual(['height', 'kind', CUT, 'paint', 'owner', WATER])
    expect(next.order).not.toContain('cut.by')
    expect(next.hidden).toEqual(['kind'])
  })

  it('a new one that starts hidden is hidden, and so is what somebody else has hidden meanwhile', () => {
    const now = with_([...TREES, column('paint')], ['paint', 'height'])
    expect(carriedDraft(LAYOUT, now, begun).hidden).toEqual(['height', 'kind', 'paint'])
  })

  it('what somebody else has moved meanwhile stays where they put it', () => {
    const mine = move(WATER, 1, move('height', 0))
    const order = (...all: readonly string[]): readonly GridColumn[] =>
      all.flatMap((path) => TREES.filter((one) => one.path === path || one.top?.id === path))
    // the owner was put first, and a column in the first heading
    const now = with_([
      ...order('no', 'owner', 'kind'),
      ...under('cut', 'why', 'day', 'by'),
      ...order('height', 'water'),
    ])
    const next = carriedDraft(LAYOUT, now, mine)
    expect(ids(next, now)).toEqual(['height', WATER, 'owner', 'kind', 'cut.why'])
    expect(next.order.slice(-3)).toEqual(['cut.why', 'cut.day', 'cut.by'])
    expect(movedOf(next, now)).toEqual([['height', WATER], []])
    // where nobody has, it is what they had
    const same = move(CUT, 2, move('kind', 3), 'cut.day')
    expect(carriedDraft(LAYOUT, LAYOUT, same)).toEqual(same)
  })

  it('who has only hidden something gets the order of by now', () => {
    const only = withShown(LAYOUT, START, ['kind'], false) ?? START
    const now = with_([TREES[0] ?? column('no'), ...TREES.slice(1).toReversed()])
    expect(carriedDraft(LAYOUT, now, only)).toEqual({ ...draftOf(now), hidden: ['kind'] })
  })

  it('another name alone is no other table', () => {
    const [first, ...rest] = LAYOUT.columns
    const renamed = { ...LAYOUT, columns: [{ path: 'no', ...first, label: { tr: 'x' } }, ...rest] }
    expect(isOtherLayout(LAYOUT, renamed)).toBe(false)
  })
})

it('once it is saved everybody has the table like that', () => {
  const draft = withShown(LAYOUT, move(WATER, 0), ['height'], false) ?? START
  const next = layoutAfter(LAYOUT, draft)
  expect(next.columns[0]?.path).toBe('no')
  expect(draftOf(next)).toEqual({ order: draft.order, hidden: draft.hidden })
  expect(movedOf(draftOf(next), next)).toEqual([[], []])
})
