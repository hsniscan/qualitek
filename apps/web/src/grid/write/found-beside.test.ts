import { describe, expect, it } from 'vitest'
import type { CellSpot } from './cell-spot.ts'
import { foundTogether, namesAnew } from './found-beside.ts'
import type { Beside } from './lookup.ts'
import { fresh, type NewCell, type Pending, type PendingCell } from './pending.ts'

// A record that was found beside others of its row, and the row has others now (decision 0024, section 10.13).

const DRAWING: CellSpot = { field: 'iso', link: true, key: true }
const LINE: CellSpot = { field: 'line', link: true }
const SPOOL: CellSpot = { field: 'spool', link: true, key: true, within: ['iso', 'line'] }
const link = (spot: CellSpot, id: string | null, more: Partial<PendingCell> = {}): PendingCell => ({
  ...{ spot, text: id ?? '', value: id, bases: [''] },
  look: { path: spot.field, of: 'link', parts: [{ text: id ?? '', id: id ?? '' }] },
  ...more,
})
const spool = (beside: Beside, more: Partial<PendingCell> = {}): PendingCell =>
  link(SPOOL, 's1', { text: 'SP-01', beside, ...more })
const row = (...cells: readonly PendingCell[]): Pending => ({
  ...{ ...fresh, id: 'row', record: 'r1', view: 'welds', near: [], version: null, at: 7 },
  ...{ kind: 'create', phase: 'draft', cells, draft: { place: 1, needs: [], number: null } },
})
const soughtIn = (one: Pending): readonly (string | undefined)[] =>
  namesAnew([one]).sought.map(({ cells }) => cells[0]?.text)

describe('a spool of a new row', () => {
  it('whose drawing is another one goes out of the row and is looked for by its name', () => {
    const one = row(link(DRAWING, 'i2'), spool({ iso: 'i1' }))
    const { queue, sought } = namesAnew([one])
    expect(queue).toHaveLength(2)
    expect(queue[0]).toEqual(row(link(DRAWING, 'i2')))
    expect(queue[1]).toBe(sought[0])
    expect(sought).toMatchObject([
      {
        ...{ kind: 'update', phase: 'lookup', record: 'r1', view: 'welds', at: 7 },
        cells: [
          { spot: SPOOL, text: 'SP-01', look: { path: 'spool', parts: [{ text: 'SP-01' }] } },
        ],
        near: [
          { spot: { field: 'iso' }, plain: '"i2"' },
          { spot: { field: 'line' }, plain: '' },
        ],
      },
    ])
    expect(sought[0]?.cells[0]).not.toHaveProperty('value')
  })

  it.each<readonly [string, readonly PendingCell[], Beside, boolean]>([
    ['the same drawing', [link(DRAWING, 'i1')], { iso: 'i1' }, false],
    ['no drawing any more', [link(DRAWING, null)], { iso: 'i1' }, false],
    ['a drawing where there was none', [link(DRAWING, 'i1')], {}, true],
    [
      'the same drawing and another line',
      [link(DRAWING, 'i1'), link(LINE, 'l2')],
      { iso: 'i1', line: 'l1' },
      true,
    ],
    ['the same of both', [link(DRAWING, 'i1'), link(LINE, 'l1')], { iso: 'i1', line: 'l1' }, false],
  ])('beside %s', (_what, cells, beside, isSought) => {
    expect(soughtIn(row(...cells, spool(beside)))).toEqual(isSought ? ['SP-01'] : [])
  })

  it('chosen from a list is looked for by its own number, without that of the drawing before', () => {
    const look = {
      path: 'spool',
      of: 'link',
      parts: [{ text: 'S', id: 's1' }],
      isChosen: true,
    } as const
    const chosen = (more: object): Pending =>
      row(link(DRAWING, 'i2'), spool({ iso: 'i1' }, { text: 'S', look, ...more }))
    expect(soughtIn(chosen({ shown: 'ISO-1 / SP-01' }))).toEqual(['SP-01'])
    expect(soughtIn(chosen({ shown: 'SP-01' }))).toEqual(['SP-01'])
    // after the page was loaded again nobody knows its name yet: what was typed to find it is another one's
    const unnamed = [chosen({})]
    expect(namesAnew(unnamed).queue).toBe(unnamed)
  })

  it('that came along goes on as such', () => {
    const one = row(link(DRAWING, 'i2'), spool({ iso: 'i1' }, { isCarried: true, on: 'iso||' }))
    expect(namesAnew([one]).sought[0]?.cells[0]).toMatchObject({ isCarried: true, on: 'iso||' })
  })

  it('waits under another name the person has typed over it, and is looked for once that is gone', () => {
    const one = row(link(DRAWING, 'i2'), spool({ iso: 'i1' }))
    const over = (phase: Pending['phase'], more: Partial<PendingCell> = {}): Pending => ({
      ...{ ...fresh, id: 'over', record: 'r1', view: 'welds', near: [], version: null, at: 8 },
      ...{ kind: 'update', phase },
      cells: [{ spot: SPOOL, text: 'SP-07', bases: ['"s1"'], ...more }],
    })
    for (const phase of ['lookup', 'listed'] as const) {
      const queue = [one, over(phase)]
      expect(namesAnew(queue)).toEqual({ queue, sought: [] })
    }
    // Only a box that is open, what came along, and what is typed into another row: none is a name of theirs over it.
    const others = [
      over('box'),
      over('lookup', { isCarried: true }),
      { ...over('lookup'), record: 'r2' },
    ]
    for (const other of [null, ...others])
      expect(namesAnew(other === null ? [one] : [one, other]).sought).toHaveLength(1)
  })

  it('stays as it is once the row was sent, and in a record', () => {
    const cells = [link(DRAWING, 'i2'), spool({ iso: 'i1' })]
    const sent: Pending = { ...row(...cells), phase: 'sent', request: { id: 'q', version: 0 } }
    const record: Pending = {
      ...{ ...fresh, id: 'one', record: 'r2', view: 'welds', near: [], version: 1, at: 7 },
      ...{ kind: 'update', phase: 'waiting', cells },
    }
    const queue = [sent, record]
    expect(namesAnew(queue).queue).toBe(queue)
  })
})

it('what a row begins with was found together, but what is known to be found elsewhere', () => {
  const begins: readonly NewCell[] = [link(DRAWING, 'i2'), link(SPOOL, 's1')]
  expect(foundTogether(begins)[1]?.beside).toEqual({ iso: 'i2' })
  expect(foundTogether([link(DRAWING, 'i2'), spool({ iso: 'i1' })])[1]?.beside).toEqual({
    iso: 'i1',
  })
  expect(foundTogether(begins)[0]).not.toHaveProperty('beside')
})
