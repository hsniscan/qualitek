import type { CellRule } from '../write/cell-rule.ts'
import { readCell, visible, type SheetAnswers } from '../write/read-cell.ts'
import type { DecimalSign } from '../write/read-number.ts'
import type { FoundText, PasteContext } from './column.ts'

// What the numbers of one column leave open (decision 0027, section 6): which sign its decimals have, and whether 0,25
// of a percentage is a quarter of it all. Read by the reader of the cells, without the limits of the column: what does
// not fit into it is evidence all the same.

const SIGNS = ['.', ','] as const

const loose = ({ type, unit }: CellRule): CellRule => ({
  type,
  required: false,
  ...(unit === undefined ? {} : { unit }),
})

/** The numbers of a cell; null: it has none that can be read so. */
function numbersOf(
  text: string,
  rule: CellRule,
  context: PasteContext,
  decimalSign: DecimalSign | null,
): readonly number[] | null {
  const sheet: SheetAnswers = { decimalSign, isShare: false, dateOrder: null }
  const cell = readCell(text, loose(rule), { ...context, sheet })
  if (cell.kind !== 'value' || cell.value === null) return null
  const { value } = cell
  if (typeof value === 'number') return [value]
  return typeof value === 'object' && 'from' in value ? [value.from, value.to] : null
}

export interface SignOption {
  readonly sign: DecimalSign
  /** What the sample is then: one number, or two of a range. */
  readonly numbers: readonly number[]
}

export interface SignEvidence {
  readonly isMixed: boolean
  readonly ask: {
    readonly sample: FoundText
    readonly options: readonly SignOption[]
    readonly suggested: DecimalSign | null
  } | null
}

/**
 * Asked wherever one sign has three digits after it, also in a column that keeps three decimals: "1.250" of a Turkish
 * worksheet is a thousand there too. The other cells only mark an answer.
 */
export function signEvidence(
  texts: readonly FoundText[],
  rule: CellRule,
  context: PasteContext,
): SignEvidence {
  const clear = new Set<DecimalSign>()
  const open: { readonly sample: FoundText; readonly options: readonly SignOption[] }[] = []
  for (const sample of texts) {
    if (!/[.,]/u.test(sample.text)) continue
    const options = SIGNS.flatMap((sign) => {
      const numbers = numbersOf(sample.text, rule, context, sign)
      return numbers === null ? [] : [{ sign, numbers }]
    })
    const [one, other] = options
    if (one === undefined) continue
    if (other === undefined) clear.add(one.sign)
    else if (one.numbers.join() !== other.numbers.join()) open.push({ sample, options })
  }
  const [first] = open
  if (first === undefined) return { isMixed: false, ask: null }
  if (clear.size > 1) return { isMixed: true, ask: null }
  const [suggested = null] = clear
  return { isMixed: false, ask: { ...first, suggested } }
}

export const isPercentage = ({ type, unit }: CellRule): boolean =>
  unit === '%' && (type === 'number' || type === 'range')

/** "%0,5" says itself what it is. */
export const hasPercentSign = (text: string): boolean => text.includes('%')

const isUpToOne = (one: number): boolean => one !== 0 && Math.abs(one) <= 1

/** Whether it depends on the answer what this cell is. */
export const mayBeShare = (text: string, numbers: readonly number[]): boolean =>
  !hasPercentSign(text) && numbers.some(isUpToOne)

export interface PercentEvidence {
  readonly isMixed: boolean
  readonly ask: {
    /** Of a part of one and of 1 itself the first, where there are such. */
    readonly samples: readonly (FoundText & { readonly number: number })[]
    /** The rest of the column is above one: only 1 is unclear. */
    readonly isOnlyOne: boolean
  } | null
}

export function percentEvidence(
  texts: readonly FoundText[],
  rule: CellRule,
  context: PasteContext,
  decimalSign: DecimalSign | null,
): PercentEvidence {
  const unmarked = texts.flatMap((found) => {
    if (hasPercentSign(found.text)) return []
    // While nobody said what "1.000" is, it may be 1.
    const own = visible(found.text).includes(',') ? ',' : '.'
    const numbers =
      numbersOf(found.text, rule, context, decimalSign) ??
      numbersOf(found.text, rule, context, own) ??
      []
    return numbers.map((number) => ({ ...found, number }))
  })
  const sizes = unmarked.map((one) => ({ one, size: Math.abs(one.number) }))
  const part = sizes.find(({ size }) => size > 0 && size < 1)?.one
  const whole = sizes.find(({ size }) => size === 1)?.one
  const isAnyAbove = sizes.some(({ size }) => size > 1)
  if (part === undefined && whole === undefined) return { isMixed: false, ask: null }
  if (part !== undefined && isAnyAbove) return { isMixed: true, ask: null }
  const samples = [part, whole].filter((one) => one !== undefined)
  return { isMixed: false, ask: { samples, isOnlyOne: isAnyAbove } }
}
