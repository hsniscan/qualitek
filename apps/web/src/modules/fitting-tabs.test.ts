import { describe, expect, it } from 'vitest'
import { fittingTabs } from './fitting-tabs.ts'

const widths = [100, 100, 100, 100]

describe('fittingTabs', () => {
  it.each([
    ['all while nothing has been measured', 4, 0, null, [0, 1, 2, 3]],
    [
      'all when they just fit, without room for "Diğer"',
      4,
      0,
      { widths, available: 400 },
      [0, 1, 2, 3],
    ],
    [
      'those from the left that leave room for "Diğer"',
      4,
      0,
      { widths, available: 399 },
      [0, 1, 2],
    ],
    [
      'the open one instead of the last that would fit',
      4,
      3,
      { widths, available: 399 },
      [0, 1, 3],
    ],
    ['the open one alone where there is no room for more', 4, 2, { widths, available: 120 }, [2]],
    // Measured for other tabs than there are now: until they are measured, all.
    ['all when the measure is of another module', 3, 0, { widths, available: 150 }, [0, 1, 2]],
  ] as const)('keeps %s', (_name, count, active, space, expected) => {
    expect(fittingTabs(count, active, space)).toEqual(expected)
  })

  it('leaves no gap: after the first that does not fit only the open one follows', () => {
    const space = { widths: [100, 200, 50, 50], available: 300 }
    expect(fittingTabs(4, 0, space)).toEqual([0])
    expect(fittingTabs(4, 3, space)).toEqual([0, 3])
  })
})
