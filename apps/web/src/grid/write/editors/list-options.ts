import { foldKey } from '@qualitek/engine/records'
import type { CellContext } from '../../cell-value.ts'
import type { CellOption, CellRule } from '../cell-rule.ts'
import { namedOptions, optionsBeginning } from '../match-options.ts'
import type { CellValue } from '../read-cell.ts'

// What the list of an open cell shows (decision 0024, section 2). The text in the box says everything: of
// several the ticks are read from it and written into it, so that one reader decides what is saved.

const YES = 'yes'
const NO = 'no'

export function optionsOf(
  { type, options = [] }: CellRule,
  { t, locale }: Pick<CellContext, 't' | 'locale'>,
): readonly CellOption[] {
  if (type !== 'boolean') return options
  return [
    { id: YES, label: { [locale]: t('grid_yes') }, active: true },
    { id: NO, label: { [locale]: t('grid_no') }, active: true },
  ]
}

export const valueOfOption = ({ type }: CellRule, id: string): CellValue =>
  type === 'boolean' ? id === YES : id

/** The options a value names. */
export function idsOf(value: CellValue | null): readonly string[] {
  if (typeof value === 'boolean') return [value ? YES : NO]
  return [value].flat().filter((one) => typeof one === 'string')
}

/** Those a text may mean; one that is out of use only where the cell has it already. */
export function fitting(
  options: readonly CellOption[],
  text: string,
  now: readonly string[],
): readonly CellOption[] {
  const offered = options.filter(({ id, active }) => active || now.includes(id))
  const wanted = foldKey(text.trim())
  if (wanted === '') return offered
  const first = new Set(optionsBeginning(offered, text))
  const inside = offered.filter(
    (option) =>
      !first.has(option) &&
      Object.values(option.label).some((label) => foldKey(label).includes(wanted)),
  )
  return [...first, ...inside]
}

export interface Several {
  readonly chosen: readonly string[]
  /** The end of the text, when it names nothing yet. */
  readonly rest: string
}

/** Of a cell that takes several: what is ticked, by the text in the box. */
export function severalIn(
  options: readonly CellOption[],
  text: string,
  now: readonly string[],
): Several {
  const parts = text
    .split(/[;\n]/u)
    .map((part) => part.trim())
    .filter((part) => part !== '')
  const named = parts.map((part) => {
    const [one, ...others] = namedOptions(options, part, now)
    return one !== undefined && others.length === 0 ? one.id : null
  })
  const isOpenEnd = named.at(-1) === null
  return {
    chosen: [...new Set(named.filter((id) => id !== null))],
    rest: isOpenEnd ? (parts.at(-1) ?? '') : '',
  }
}

/** The text after one was ticked or unticked; what was typed to find it goes. */
export function withTicked(
  options: readonly CellOption[],
  { chosen }: Several,
  id: string,
  nameOf: (option: CellOption) => string,
): string {
  const next = chosen.includes(id) ? chosen.filter((one) => one !== id) : [...chosen, id]
  return options
    .filter((option) => next.includes(option.id))
    .map(nameOf)
    .join('; ')
}
