/** Automatic numbers: 'OBS-{0000}' is OBS-0001, and OBS-10000 after OBS-9999 (decision 0019 §2). */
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
