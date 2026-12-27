// The order everybody finds a table in, as it is compiled (decision 0031, "Ortak düzen nerede durur"; K34, K40).
import type { JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import { describe, expect, it } from 'vitest'
import {
  columnPlaces,
  compileAccess,
  designColumns,
  planArchiveColumn,
  planArrange,
} from '../../src/index.ts'
import type { CompiledTable } from '../../src/access/view-compile.ts'
import { blocksOf } from '../../src/arrange/index.ts'
import { pick, randomFrom } from '../records/random.ts'
import { change } from '../support.ts'
import { added, FIELD, gone, JOINTS, OTHER_FIELD, returned } from '../tables/support.ts'
import { shuffled } from './support.ts'

const ROUNDS = Number(process.env['ARRANGE_ROUNDS'] ?? 25)

const tableOf = (definition: JsonObject): CompiledTable => {
  const table = compileAccess(definition).tables.get('joints')
  if (table === undefined) throw new Error('there is no such table')
  return table
}
const screen = (definition: JsonObject): readonly string[] =>
  tableOf(definition).columns.map(({ path }) => path)
const hiddenIn = (definition: JsonObject): readonly string[] =>
  tableOf(definition).columns.flatMap(({ path, startsHidden }) => (startsHidden ? [path] : []))

/** The number stays at the left; it is written in the middle of the columns. */
const BASE = change(JOINTS, { at: ['views', 'joints', 'frozen'], set: ['joint_no'] })
const READY = screen(BASE)
const MOVABLE = READY.filter((path) => path !== 'joint_no')

const withLayout = (
  order: readonly string[],
  hidden: readonly string[] = [],
  base: JsonObject = BASE,
): JsonObject =>
  change(base, { at: ['views', 'joints', 'layout'], set: { id: 'abcdefabcdef', order, hidden } })
/** The columns with some of them put first. */
const first = (...paths: readonly string[]): readonly string[] => [
  ...paths,
  ...MOVABLE.filter((path) => !paths.includes(path)),
]
const leftOf = (definition: JsonObject, path: string): string | undefined => {
  const all = screen(definition)
  return all[all.indexOf(path) - 1]
}

describe('a table as it was arranged for everybody', () => {
  it('stands as its view is written until somebody does', () => {
    const { layout, ready, columns } = tableOf(BASE)
    expect(layout).toBeNull()
    expect(ready).toEqual(READY)
    expect(columns.some(({ startsHidden }) => startsHidden)).toBe(false)
    expect(READY.indexOf('joint_no')).toBeGreaterThan(0)
  })

  it('stands in that order, the frozen ones first, with what starts hidden still in it', () => {
    const { layout, ready, columns } = tableOf(withLayout(first('size', 'boss'), ['boss', 'span']))
    expect(columns.map(({ path }) => path)).toEqual(['joint_no', ...first('size', 'boss')])
    expect(columns.filter((one) => one.startsHidden).map(({ path }) => path)).toEqual([
      ...['boss', 'span'],
    ])
    expect([layout, ready]).toEqual(['abcdefabcdef', READY])
  })

  it('without an order it stands as it is written, and hides all the same', () => {
    const definition = withLayout([], ['boss'])
    expect(screen(definition)).toEqual(READY)
    expect(hiddenIn(definition)).toEqual(['boss'])
  })

  it('neither moves nor hides a frozen one, and says nothing of a name that is no column', () => {
    const order = ['nobody', 'joint_no', ...first('size'), 'also.nobody[3]']
    const definition = withLayout(order, ['joint_no', 'nobody'])
    expect(screen(definition)).toEqual(screen(withLayout(first('size'))))
    expect(hiddenIn(definition)).toEqual([])
  })

  it('keeps the columns under one heading together', () => {
    const order = first('right.metal', 'size', 'right.heat')
    expect(screen(withLayout(order)).slice(1, 4)).toEqual(['right.metal', 'right.heat', 'size'])
  })
})

describe('the lists of "Tabloyu düzenle"', () => {
  const compiled = compileAccess(withLayout(first('right.heat', 'size')))
  const definition = withLayout(first('right.heat', 'size'))

  it('are in the same order, a group where its first column stands', () => {
    const places = columnPlaces(definition, 'joints', compiled)?.map(({ after }) => after) ?? []
    expect(places.slice(0, 3)).toEqual(['joint_no', 'group:sides', 'size'])
    const columns = designColumns(definition, 'joints', compiled)?.map(({ place }) => place) ?? []
    expect(columns).toEqual(places)
    expect(columnPlaces(BASE, 'joints')?.map(({ after }) => after)).toEqual(
      columnPlaces(JOINTS, 'joints')?.map(({ after }) => after),
    )
  })
})

describe('a column that was added since', () => {
  const add = (definition: JsonObject, after: string, field = FIELD): JsonObject =>
    added(definition, { after, field, label: field }).definition

  it('stands to the right of the one that was chosen, wherever that is', () => {
    const definition = add(withLayout(first('size', 'boss')), 'size')
    expect(screen(definition)).toEqual(['joint_no', ...first('size', FIELD, 'boss')])
  })

  it('stands first where a frozen one was chosen, though that is written in the middle', () => {
    expect(screen(add(withLayout(first('size')), 'joint_no')).slice(0, 3)).toEqual([
      ...['joint_no', FIELD, 'size'],
    ])
  })

  it('stands behind the last block of a group, whichever that is on screen', () => {
    const order = first('right.heat', 'size', 'left.heat', 'span')
    const definition = add(withLayout(order), 'group:sides')
    expect(READY.findIndex((path) => path.startsWith('left.'))).toBeLessThan(
      READY.findIndex((path) => path.startsWith('right.')),
    )
    // an item that is out of use stands in the table all the same, and was not moved
    const last = screen(definition)
    expect(last[last.indexOf(FIELD) - 1]).toBe('old.metal')
    const all = add(
      withLayout([...order.filter((path) => !path.startsWith('left.')), 'left.heat']),
      'group:sides',
    )
    expect(leftOf(all, FIELD)).toBe('left.metal')
  })

  it('does not move when the one beside it is taken away, and that one finds its place again', () => {
    const arranged = add(withLayout(first('boss', 'span')), 'span')
    const away = gone(arranged, 'span')
    expect(screen(away).slice(0, 4)).toEqual(['joint_no', 'boss', FIELD, MOVABLE[0]])
    expect(screen(returned(away, 'span'))).toEqual(screen(arranged))
  })

  it('stands beside what was chosen, not beside one that was taken away from there before', () => {
    // 'span' stood to the right of 'size' in the view, and first on screen
    expect(READY[READY.indexOf('size') + 1]).toBe('span')
    const away = gone(withLayout(first('span')), 'span')
    expect(leftOf(add(away, 'size'), FIELD)).toBe('size')
  })

  it('a second one beside the first', () => {
    const one = add(withLayout(first('size')), 'size')
    const both = add(one, FIELD, OTHER_FIELD)
    expect(screen(both).slice(0, 4)).toEqual(['joint_no', 'size', FIELD, OTHER_FIELD])
    expect(screen(gone(both, FIELD)).slice(0, 3)).toEqual(['joint_no', 'size', OTHER_FIELD])
  })
})

it('a column taken away comes back to its place, hidden if it was, though the table was arranged meanwhile', () => {
  const hidden = withLayout(first('size', 'span', 'boss'), ['span'])
  const away = gone(hidden, 'span')
  const order = screen(away).slice(1)
  const again = planArrange(
    away,
    { view: 'joints', order: [...order.slice(2), ...order.slice(0, 2)], hidden: ['boss'] },
    '0123456789ab',
  )
  if (!again.ok) throw new Error(JSON.stringify(again))
  const back = returned(again.definition, 'span')
  expect(leftOf(back, 'span')).toBe('size')
  expect(hiddenIn(back)).toEqual(['span', 'boss'])
  expect(screen(back).filter((path) => path !== 'span')).toEqual(screen(again.definition))
})

describe('at random', () => {
  const NEW = Array.from({ length: 6 }, (_, i) => `field_${String(i).repeat(12)}`)

  /** Every heading in one piece, as far as its columns are neighbours in the view. */
  function expectWhole(definition: JsonObject, at: string): void {
    const { ready, columns } = tableOf(definition)
    const written = ready.flatMap((path) => columns.filter((one) => one.path === path))
    expect(columns).toHaveLength(ready.length)
    for (const { columns: inside } of blocksOf(written)) {
      const places = inside.map((one) => columns.indexOf(one))
      expect(Math.max(...places) - Math.min(...places), at).toBe(inside.length - 1)
    }
  }

  /**
   * Whether one that is away stood beside the column in the view. With both away nobody can tell any more which of them an
   * added one was put beside: the definition is the same either way.
   */
  const stoodBeside = (definition: JsonObject, field: string): boolean =>
    JSON.stringify(get(get(definition['record_types'], 'joint'), 'archived_fields') ?? {}).match(
      new RegExp(`"(?:before|after)":"${field}"`, 'u'),
    ) !== null

  it('columns are added, taken away and brought back while the table is arranged over and over', () => {
    const next = randomFrom(146)
    const seen = { arranged: 0, added: 0, away: 0, back: 0, carried: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      let definition = withLayout(shuffled(next, MOVABLE))
      const steps: string[] = []
      const unused = [...NEW]
      let isAllNamed = true
      for (let step = 0; step < 14; step += 1) {
        const before = screen(definition)
        const at = (): string => `round ${String(round)}: ${steps.join('; ')}`
        const archive = get(get(definition['record_types'], 'joint'), 'archived_fields') ?? {}
        const away = Object.keys(archive)
        const kind = pick(next, ['arrange', 'add', 'add', 'archive', 'archive', 'restore'] as const)
        if (kind === 'arrange') {
          const order = shuffled(
            next,
            before.filter((path) => path !== 'joint_no'),
          )
          const hidden = order.filter(
            (path) => (path === 'zone' || path === 'span') && next() < 0.5,
          )
          const id = String(100_000_000_000 + round * 100 + step)
          const plan = planArrange(definition, { view: 'joints', order, hidden }, id)
          if (!plan.ok) continue
          steps.push(`arranged ${order.join(' ')}`)
          definition = plan.definition
          const layout = get(get(definition['views'], 'joints'), 'layout')
          const saved = get(layout, 'order') as readonly string[]
          // what is written is what is seen: the server and the compiled table agree
          if (saved.length > 0)
            expect(
              saved.filter((path) => before.includes(path)),
              at(),
            ).toEqual(screen(definition).slice(1))
          expect(hiddenIn(definition).toSorted(), at()).toEqual(hidden.toSorted())
          if (saved.some((path) => !before.includes(path))) seen.carried += 1
          seen.arranged += 1
          isAllNamed = true
        } else if (kind === 'add' && unused.length > 0) {
          const field = unused.shift() ?? ''
          const after = pick(next, columnPlaces(definition, 'joints') ?? []).after
          steps.push(`added ${field} after ${after}`)
          const isReady = tableOf(definition).ready.join() === before.join()
          definition = added(definition, { after, field, label: field }).definition
          expect(
            screen(definition).filter((path) => path !== field),
            at(),
          ).toEqual(before)
          const isLast = (path: string): boolean =>
            after === 'group:sides' ? /^(?:left|right|old)\./u.test(path) : path === after
          if (!isReady) expect(leftOf(definition, field), at()).toBe(before.findLast(isLast))
          seen.added += 1
          isAllNamed = false
        } else if (kind === 'archive') {
          const field = pick(
            next,
            before.filter((path) => !path.includes('.') && !path.includes('[')),
          )
          if (!isAllNamed && stoodBeside(definition, field)) continue
          const plan = planArchiveColumn(definition, { view: 'joints', field })
          if (!plan.ok) continue
          steps.push(`took ${field} away`)
          definition = plan.definition
          expect(screen(definition), at()).toEqual(before.filter((path) => path !== field))
          // at once it is back where it was
          expect(screen(returned(definition, field)), at()).toEqual(before)
          seen.away += 1
        } else if (kind === 'restore' && away.length > 0) {
          const field = pick(next, away)
          steps.push(`brought ${field} back`)
          definition = returned(definition, field)
          expect(screen(definition), at()).toContain(field)
          seen.back += 1
        } else continue
        expectWhole(definition, at())
      }
    }
    for (const [what, count] of Object.entries(seen))
      expect(count, what).toBeGreaterThan(ROUNDS / 4)
  }, 240_000)
})
