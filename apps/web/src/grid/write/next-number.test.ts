import { expect, it } from 'vitest'
import { nextNumber } from './next-number.ts'

it.each([
  ['W07', 'W08'],
  ['W09', 'W10'],
  ['W099', 'W100'],
  ['W99', 'W100'],
  ['7', '8'],
  ['S1W05', 'S1W06'],
  ['W-04-12', 'W-04-13'],
  ['W99999999999999999999', 'W100000000000000000000'],
  // a repair, however it is written: the one after it would be a weld nobody has made
  ['W04R1', null],
  ['w04r2', null],
  ['W04-R1', null],
  ['W04 / C2', null],
  // no number at its end
  ['W07A', null],
  ['', null],
  ['W', null],
])('after %s comes %s', (before, after) => {
  expect(nextNumber(before)).toBe(after)
})
