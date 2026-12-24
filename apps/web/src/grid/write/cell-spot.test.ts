import { describe, expect, it } from 'vitest'
import { changesOf, plainOf, spotKey, valueAt, withValueAt } from './cell-spot.ts'

const link = { field: 'iso', link: true } as const
const heat = { field: 'sides.heat_no', item: 'side_1' }

describe('a cell in its record', () => {
  it('is written in the form of its field', () => {
    const cells = [
      { spot: { field: 'day' }, value: '2026-12-24' },
      { spot: { field: 'note' }, value: null },
      { spot: heat, value: 'H1' },
      { spot: { field: 'sides.material', item: 'side_1' }, value: 'A106' },
      { spot: { field: 'sides.heat_no', item: 'side_2' }, value: 'H2' },
      { spot: link, value: 'iso-1' },
      { spot: { field: 'spool', link: true } as const, value: null },
      { spot: { field: 'reports', link: true, many: true } as const, value: ['a', 'b'] },
      { spot: { field: 'welders', slot: 0, link: true } as const, value: 'k-1' },
      { spot: { field: 'welders', slot: 2, link: true } as const, value: null },
    ]
    expect(changesOf(cells)).toEqual({
      day: '2026-12-24',
      note: null,
      sides: { side_1: { heat_no: 'H1', material: 'A106' }, side_2: { heat_no: 'H2' } },
      iso: { id: 'iso-1' },
      spool: null,
      reports: { replace: [{ id: 'a' }, { id: 'b' }] },
      welders: {
        set: [
          { slot: 0, id: 'k-1' },
          { slot: 2, id: null },
        ],
      },
    })
  })

  it('is taken over from another answer, and nothing beside it', () => {
    const at = (slot: number, id: string): object => ({ slot, id })
    const old = {
      day: 'old',
      sides: { one: { heat_no: 'old', material: 'M' }, two: { heat_no: 'H2' } },
      welders: { items: [at(1, 'old'), at(2, 'k-2')], hiddenSlots: [0] },
    }
    const now = {
      day: null,
      sides: { one: { heat_no: 'H1', material: 'other' } },
      welders: { items: [at(0, 'k-0'), at(1, 'k-1'), at(3, 'other')], hiddenSlots: [2] },
    }
    const taken = [
      { field: 'day' },
      { field: 'sides.heat_no', item: 'one' },
      { field: 'welders', slot: 0 },
      { field: 'welders', slot: 1 },
      { field: 'welders', slot: 2 },
    ].reduce<Readonly<Record<string, unknown>>>(
      (all, spot) => withValueAt(all, spot, valueAt(now, spot)),
      old,
    )
    expect(taken).toEqual({
      day: null,
      sides: { one: { heat_no: 'H1', material: 'M' }, two: { heat_no: 'H2' } },
      welders: { items: [at(0, 'k-0'), at(1, 'k-1')], hiddenSlots: [2] },
    })
    expect(old.day).toBe('old')
  })

  it('is read back as what was written, whatever it is called', () => {
    const item = (id: string, slot?: number): object => ({
      ...{ link: `l-${id}`, id, key: `K ${id}`, label: id },
      ...(slot === undefined ? {} : { slot }),
    })
    const values = {
      sides: { side_1: { heat_no: 'H1' } },
      iso: { items: [item('iso-1')], hasHidden: false },
      welders: { items: [item('k-2', 2)], hasHidden: true, hiddenSlots: [1] },
      reports: { items: [item('a'), item('b')], hasHidden: false },
      company: { id: 'p-1', name: 'Somebody' },
      inspector: { other: true },
      thickness: { from: 1, to: 2 },
    }
    const at = (spot: Parameters<typeof valueAt>[1]): string => plainOf(valueAt(values, spot))
    expect(at(heat)).toBe(plainOf('H1'))
    expect(at({ ...heat, item: 'side_2' })).toBe(plainOf(null))
    expect(at(link)).toBe(plainOf('iso-1'))
    expect(at({ field: 'welders', slot: 2 })).toBe(plainOf('k-2'))
    expect(at({ field: 'welders', slot: 0 })).toBe(plainOf(null))
    // taken by somebody the person may not see: not the same as empty
    expect(at({ field: 'welders', slot: 1 })).not.toBe(plainOf(null))
    expect(at({ field: 'reports' })).toBe(plainOf(['a', 'b']))
    expect(at({ field: 'reports' })).not.toBe(plainOf(['b', 'a']))
    expect(at({ field: 'company' })).toBe(plainOf('p-1'))
    expect(at({ field: 'inspector' })).not.toBe(plainOf(null))
    expect(at({ field: 'thickness' })).toBe(plainOf({ to: 2, from: 1 }))
    // a new number of the linked record is no change of the cell
    const renamed = { items: [{ ...item('iso-1'), key: 'ISO-1A' }], hasHidden: false }
    expect(plainOf(renamed)).toBe(at(link))
    for (const text of ['Somebody', 'K iso-1']) {
      expect(JSON.stringify(Object.values(values).map(plainOf))).not.toContain(text)
    }
  })

  it('nothing said of it is not the same as empty', () => {
    const values = { day: null, sides: { side_1: { heat_no: null } }, welders: { items: [] } }
    for (const spot of [{ field: 'day' }, heat, { field: 'welders', slot: 0 }]) {
      expect(valueAt(values, spot)).not.toBeUndefined()
      expect(plainOf(valueAt(values, spot))).toBe('')
      expect(valueAt({}, spot)).toBeUndefined()
    }
  })

  it('zero and "no" are values, and a number is not its text', () => {
    const plains = [0, false, '0', '', 'false', 1].map(plainOf)
    expect(new Set(plains).size).toBe(plains.length)
    expect(
      new Set([null, undefined, '', [], { items: [], hasHidden: false }].map(plainOf)),
    ).toEqual(new Set(['']))
  })

  it('has one name for each spot', () => {
    const spots = [heat, { ...heat, item: 'side_2' }, { field: 'w' }, { field: 'w', slot: 0 }]
    expect(new Set(spots.map(spotKey)).size).toBe(spots.length)
  })
})
