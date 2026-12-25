import { describe, expect, it } from 'vitest'
import { nextStep, NO_STEPS, type Step, type Steps, type Way } from './steps.ts'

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
})
