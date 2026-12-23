/** Numbers as JSON carries them (decision 0019 §2). Nothing is rounded: a number that does not fit is refused. */
import type { FieldCode } from './errors.ts'
import { LIMITS } from './limits.ts'

/**
 * The digits of a number, in the shortest form that reads back as the same number, without an exponent. Only a very
 * small number is written with one: the large ones that are, are over the limit.
 */
export function plainNumber(value: number): string {
  const [digits = '', power] = String(value).split('e-')
  if (power === undefined) return digits
  const sign = value < 0 ? '-' : ''
  return `${sign}0.${'0'.repeat(Number(power) - 1)}${digits.replace(/[-.]/gu, '')}`
}

export const decimalsOf = (value: number): number => plainNumber(value).split('.')[1]?.length ?? 0

export interface NumberRules {
  readonly min: number | null
  readonly max: number | null
  readonly decimals: number | null
}

/** Null: the number is as the rules want it. */
export function numberProblem(
  value: number,
  { min, max, decimals }: NumberRules,
): FieldCode | null {
  if (Number.isNaN(value)) return 'wrong_type'
  if (value >= LIMITS.number || (max !== null && value > max)) return 'too_large'
  if (value <= -LIMITS.number || (min !== null && value < min)) return 'too_small'
  return decimals !== null && decimalsOf(value) > decimals ? 'too_many_decimals' : null
}

/** There is one zero. */
export const oneZero = (value: number): number => (value === 0 ? 0 : value)
