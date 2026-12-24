import { describe, expect, it } from 'vitest'
import type { GridColumn } from '../types.ts'
import {
  arrangedBlocks,
  arrangedColumns,
  AS_DEFINED,
  hiddenColumns,
  moved,
  withGroup,
  withShown,
  type Arrangement,
} from './arrangement.ts'

// Of a garden, which the program has never heard of.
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
  ...under('water', 'day', 'by'),
]
const arranged = (more: Partial<Arrangement>): Arrangement => ({ ...AS_DEFINED, ...more })
const paths = (columns: readonly GridColumn[]): readonly string[] => columns.map(({ path }) => path)
const shown = (more: Partial<Arrangement>, columns = TREES): readonly string[] =>
  paths(arrangedColumns(columns, arranged(more)))
const blocks = (arrangement: Arrangement): readonly string[] =>
  arrangedBlocks(TREES, arrangement).map(({ id }) => id)

const DEFINED = paths(TREES)

describe('the columns of a table as somebody arranged them', () => {
  it('are those of the definition until somebody does', () => {
    expect(shown({})).toEqual(DEFINED)
  })

  it('without the hidden ones, which are still offered in their place', () => {
    const arrangement = arranged({ hidden: ['cut.by', 'height'] })
    expect(shown(arrangement)).toEqual(
      DEFINED.filter((path) => path !== 'cut.by' && path !== 'height'),
    )
    expect(paths(hiddenColumns(TREES, arrangement))).toEqual(['cut.by', 'height'])
    expect(paths(arrangedBlocks(TREES, arrangement).flatMap((block) => block.columns))).toEqual(
      DEFINED.slice(1),
    )
  })

  it('the frozen ones stay where they are, whatever was saved', () => {
    const order = ['height', 'no', 'kind']
    expect(shown({ hidden: ['no'], order })).toEqual([
      ...['no', 'height', 'water.day', 'water.by', 'kind', 'cut.day', 'cut.by', 'cut.why'],
    ])
  })

  it('a name that is no column any more says nothing', () => {
    expect(shown({ hidden: ['gone'], order: ['gone', 'also.gone'], open: ['gone'] })).toEqual(
      DEFINED,
    )
    expect(hiddenColumns(TREES, arranged({ hidden: ['gone'] }))).toEqual([])
  })

  it('are never none: what was left has gone from the definition', () => {
    const rest = TREES.slice(1)
    expect(shown({ hidden: paths(rest) }, rest)).toEqual(paths(rest))
  })
})

describe('a column that came after somebody had arranged the others', () => {
  const order = ['height', 'cut.why', 'cut.day', 'cut.by', 'kind', 'water.by', 'water.day']
  const added = (path: string, after: string, top?: string): readonly GridColumn[] => {
    const at = TREES.findIndex((one) => one.path === after) + 1
    const one = top === undefined ? column(path) : (under(top, path)[0] ?? column(path))
    return TREES.toSpliced(at, 0, one)
  }
  const after = (columns: readonly GridColumn[], path: string): string | undefined => {
    const all = shown({ order }, columns)
    return all[all.indexOf(path) - 1]
  }

  it('is there, beside the one it follows in the definition', () => {
    expect(after(added('age', 'height'), 'age')).toBe('height')
    expect(after(added('nail', 'cut.day', 'cut'), 'cut.nail')).toBe('cut.day')
  })

  it('stands first in its group when the definition has it first, wherever the group is', () => {
    const columns = added('first', 'kind', 'cut')
    expect(shown({ order }, columns)).toEqual([
      ...['no', 'height', 'cut.first', 'cut.why', 'cut.day', 'cut.by', 'kind'],
      ...['water.by', 'water.day'],
    ])
  })

  it('stands first of all behind the frozen ones when nothing else is before it', () => {
    expect(after(added('age', 'no'), 'age')).toBe('no')
  })

  it('a whole group comes behind what it follows, in one piece', () => {
    const at = TREES.findIndex(({ path }) => path === 'height')
    const columns = TREES.toSpliced(at, 0, ...under('soil', 'kind', 'depth'))
    expect(shown({ order }, columns)).toEqual([
      ...['no', 'height', 'cut.why', 'cut.day', 'cut.by', 'soil.kind', 'soil.depth', 'kind'],
      ...['water.by', 'water.day'],
    ])
  })

  it('is seen though its whole group was hidden', () => {
    const hidden = ['cut.day', 'cut.by', 'cut.why']
    expect(shown({ hidden }, added('nail', 'cut.day', 'cut'))).toContain('cut.nail')
  })
})

describe('moving', () => {
  const [kind, cut, height, water] = ['kind', 'cut.day', 'height', 'water.day'] as const

  it('takes a group as a whole, and never into another', () => {
    const up = moved(TREES, AS_DEFINED, { block: cut }, -1)
    expect(blocks(up)).toEqual([cut, kind, height, water])
    expect(shown(up).slice(0, 5)).toEqual(['no', 'cut.day', 'cut.by', 'cut.why', 'kind'])
    expect(blocks(moved(TREES, up, { block: cut }, 1))).toEqual([kind, cut, height, water])
  })

  it('takes a column inside its group and no further', () => {
    const one = moved(TREES, AS_DEFINED, { block: cut, column: 'cut.by' }, -1)
    expect(shown(one).slice(2, 5)).toEqual(['cut.by', 'cut.day', 'cut.why'])
    expect(moved(TREES, one, { block: cut, column: 'cut.by' }, -1)).toEqual(one)
    // its name in the panel is the same: the block is still that of the definition
    expect(blocks(one)).toEqual([kind, cut, height, water])
  })

  it('at the ends nothing happens, nor for a name nobody has', () => {
    expect(moved(TREES, AS_DEFINED, { block: kind }, -1)).toEqual(AS_DEFINED)
    expect(moved(TREES, AS_DEFINED, { block: water }, 1)).toEqual(AS_DEFINED)
    expect(moved(TREES, AS_DEFINED, { block: 'gone' }, 1)).toEqual(AS_DEFINED)
    expect(moved(TREES, AS_DEFINED, { block: cut, column: 'gone' }, 1)).toEqual(AS_DEFINED)
  })

  it('back to the order of the definition keeps no order', () => {
    const there = moved(TREES, AS_DEFINED, { block: kind }, 1)
    expect(there.order).toHaveLength(TREES.length - 1)
    expect(moved(TREES, there, { block: kind }, -1)).toEqual(AS_DEFINED)
  })

  it('leaves the names that are gone out of what is kept', () => {
    const next = moved(TREES, arranged({ order: ['gone', 'height'] }), { block: water }, -1)
    expect(next.order).not.toContain('gone')
  })
})

describe('hiding and showing', () => {
  const some = (...names: readonly string[]): readonly GridColumn[] =>
    TREES.filter(({ path }) => names.includes(path))

  it('one, several and back', () => {
    const one = withShown(TREES, AS_DEFINED, some('height'), false)
    const all = withShown(TREES, one, some('cut.why', 'cut.day'), false)
    expect(all.hidden).toEqual(['cut.day', 'cut.why', 'height'])
    expect(withShown(TREES, all, some('cut.why', 'cut.day'), true).hidden).toEqual(['height'])
    expect(withShown(TREES, one, some('height'), true)).toEqual(AS_DEFINED)
  })

  it('a frozen one cannot be hidden, nor the last that is left', () => {
    expect(withShown(TREES, AS_DEFINED, some('no'), false)).toEqual(AS_DEFINED)
    const rest = TREES.slice(1)
    expect(withShown(rest, AS_DEFINED, rest, false)).toEqual(AS_DEFINED)
  })

  it('leaves the names that are gone out of what is kept', () => {
    const next = withShown(TREES, arranged({ hidden: ['gone', 'kind'] }), some('height'), false)
    expect(next.hidden).toEqual(['kind', 'height'])
  })
})

it('a group is opened and folded again', () => {
  const open = withGroup(AS_DEFINED, 'cut')
  expect(open.open).toEqual(['cut'])
  expect(withGroup(open, 'cut')).toEqual(AS_DEFINED)
})
