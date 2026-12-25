import { describe, expect, it } from 'vitest'
import { fresh, type Pending } from './pending.ts'
import {
  asIfDone,
  nextStep,
  NO_STEPS,
  soughtSteps,
  type Step,
  type Steps,
  type Way,
} from './steps.ts'

// The order in which steps are undone and done again (decision 0029, section 1).

const step = (id: string, place: number, more: Partial<Step> = {}): Step => ({
  ...{ id, place, kind: 'cell', view: 'log', record: 'r1', isUndone: false },
  ...{ operation: `of ${id}`, cells: [], ...more },
})
/** What is pressed, one after the other, until there is nothing left. */
function order(all: readonly Step[], way: Way): readonly string[] {
  const steps: Steps = { ...NO_STEPS, all, count: 100 }
  const next = nextStep(steps, 'log', way)
  if (next === undefined) return []
  return [
    next.id,
    ...order(
      all.filter((one) => one !== next),
      way,
    ),
  ]
}

describe('the opening of a record', () => {
  const opening = step('opening', 5, { kind: 'opening' })
  // typed into the row before its number was accepted, and saved by itself
  const own = step('own', 3)

  it('is older than whatever was typed into it, whenever that was', () => {
    expect(order([own, opening], 'undo')).toEqual(['own', 'opening'])
    expect(order([opening, own], 'undo')).toEqual(['own', 'opening'])
  })

  it('and stands between what was done in other records', () => {
    const others = [step('before', 4, { record: 'r2' }), step('after', 6, { record: 'r3' })]
    expect(order([...others, own, opening], 'undo')).toEqual(['after', 'own', 'opening', 'before'])
  })

  it('comes again before whatever was in it, in the order it was undone', () => {
    const undone = [
      step('second', 7, { isUndone: true }),
      step('first', 8, { isUndone: true }),
      step('opening', 9, { kind: 'opening', isUndone: true }),
    ]
    expect(order(undone, 'redo')).toEqual(['opening', 'first', 'second'])
  })

  it('that cannot come again takes along what lies under it, in its table and no other', () => {
    const all = [
      step('under', 7, { isUndone: true }),
      step('elsewhere', 6, { isUndone: true, view: 'other' }),
      step('opening', 5, { kind: 'opening', canDelete: false }),
    ]
    const press = { id: 'p', way: 'undo', view: 'log', record: 'r1', spots: [] } as const
    const presses = [{ ...press, step: 'opening', place: 5, at: 9 }]
    const steps: Steps = { ...NO_STEPS, all, presses, count: 9 }
    expect(asIfDone(steps).map(({ id }) => id)).toEqual(['elsewhere'])
    expect([nextStep(steps, 'log', 'redo'), nextStep(steps, 'other', 'redo')?.id]).toEqual([
      ...[undefined, 'elsewhere'],
    ])
  })
})

it('a name of a new row that is looked for once more is a step of its own again, but not one nobody has typed', () => {
  const sought = (id: string, more: object): Pending => ({
    ...{ ...fresh, id, kind: 'update', phase: 'lookup', record: 'r1', view: 'log' },
    ...{ near: [], version: null, at: 1 },
    cells: [{ spot: { field: 'spool', link: true }, text: 'SP-01', bases: [''], ...more }],
  })
  const all = [step('before', 4), step('elsewhere', 7, { record: 'r2' })]
  const steps: Steps = { ...NO_STEPS, all, count: 7 }
  const now = soughtSteps(steps, [sought('typed', {}), sought('along', { isCarried: true })])
  expect(now.all).toMatchObject([
    ...[{ id: 'before' }, { id: 'elsewhere' }],
    // as old as what was typed last into its own row
    { id: 'typed', kind: 'cell', record: 'r1', view: 'log', place: 4, operation: null },
  ])
  expect(nextStep(now, 'log', 'undo')?.id).toBe('elsewhere')
})
