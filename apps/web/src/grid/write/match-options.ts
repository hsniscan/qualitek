import { cleanText, foldKey } from '@qualitek/engine/records'
import type { CellOption } from './cell-rule.ts'

// Which option of a list a text means (decision 0024, section 2). Compared as the numbers of records are
// (foldKey): no case, one letter i, one dash.

const written = (text: string): string => foldKey(cleanText(text).replace(/ {2,}/gu, ' '))

/** Of "Alın kaynağı (BW)" also "Alın kaynağı" and "BW": people type the short one. */
function partsOf(label: string): readonly string[] {
  const [, outside, inside] = /^(.+?) ?\(([^()]+)\)$/u.exec(label) ?? []
  return outside === undefined || inside === undefined ? [] : [outside, inside]
}

const labels = ({ label }: CellOption): readonly string[] => Object.values(label)

/** How a text names an option in full; the first of these that fits any option decides. */
const NAMED: readonly ((option: CellOption, text: string) => boolean)[] = [
  (option, text) => labels(option).some((label) => written(label) === text),
  (option, text) =>
    labels(option)
      .flatMap(partsOf)
      .some((part) => written(part) === text),
  ({ id }, text) => written(id) === text,
]

/**
 * The options a text names in full. Several: it does not say which. `now` are those the cell has: of two of one name
 * the one that is already there is meant, also when it is out of use.
 */
export function namedOptions(
  options: readonly CellOption[],
  text: string,
  now: readonly string[] = [],
): readonly CellOption[] {
  const wanted = written(text)
  if (wanted === '') return []
  for (const fits of NAMED) {
    const found = options.filter((option) => fits(option, wanted))
    const kept = found.filter(({ id }) => now.includes(id))
    if (kept.length > 0) return kept
    // Two of one name, one of them out of use: the other is meant.
    const active = found.filter((option) => option.active)
    if (found.length > 0) return active.length > 0 ? active : found
  }
  return []
}

/** Those whose name begins so: what somebody who is still typing may mean, and no more than that. */
export function optionsBeginning(
  options: readonly CellOption[],
  text: string,
): readonly CellOption[] {
  const wanted = written(text)
  if (wanted === '') return []
  return options.filter(
    (option) =>
      option.active &&
      labels(option)
        .flatMap((label) => [label, ...partsOf(label)])
        .some((label) => written(label).startsWith(wanted)),
  )
}
