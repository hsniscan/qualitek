/** Automatic numbers: 'OBS-{0000}' is OBS-0001, and OBS-10000 after OBS-9999 (decision 0019 §2). */
import { foldKey } from './fold.ts'
import type { NumberPattern } from './types.ts'

const PATTERN = /^([^{}]*)\{(0+)\}([^{}]*)$/u

/** Null: the pattern does not have exactly one place for the number. */
export function readNumberPattern(pattern: string): NumberPattern | null {
  const [, prefix, zeros, suffix] = PATTERN.exec(pattern) ?? []
  if (prefix === undefined || zeros === undefined || suffix === undefined) return null
  return { prefix, digits: zeros.length, suffix }
}

export const writeNumber = ({ prefix, digits, suffix }: NumberPattern, n: number): string =>
  `${prefix}${String(n).padStart(digits, '0')}${suffix}`

/** What is longer says nothing to a counter: nobody counted so far. */
const MOST_DIGITS = 9
const WITH_ZEROS = /^0*(\d+)$/u

/**
 * The number a text has, as keys are compared: 'ndt-7' is 7 in 'NDT-{000}', since the program would call its seventh
 * 'NDT-007' beside it, and could not give 'NDT-008' where 'ndt\u2011008' stands. Null: it does not follow the pattern.
 */
export function countedIn({ prefix, suffix }: NumberPattern, text: string): number | null {
  const [own, head, tail] = [foldKey(text), foldKey(prefix), foldKey(suffix)]
  if (own.length < head.length + tail.length || !own.startsWith(head) || !own.endsWith(tail))
    return null
  const [, digits = ''] = WITH_ZEROS.exec(own.slice(head.length, own.length - tail.length)) ?? []
  return digits === '' || digits.length > MOST_DIGITS ? null : Number(digits)
}
