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

/** The first of these that fits any option decides; what is typed in full always comes before what begins so. */
const WAYS: readonly ((option: CellOption, text: string) => boolean)[] = [
  (option, text) => labels(option).some((label) => written(label) === text),
  (option, text) =>
    labels(option)
      .flatMap(partsOf)
      .some((part) => written(part) === text),
  ({ id }, text) => written(id) === text,
  (option, text) =>
    option.active &&
    labels(option)
      .flatMap((label) => [label, ...partsOf(label)])
      .some((label) => written(label).startsWith(text)),
]

/** Several: the text does not say which. None: there is no such option. */
export function matchOptions(options: readonly CellOption[], text: string): readonly CellOption[] {
  const wanted = written(text)
  if (wanted === '') return []
  for (const fits of WAYS) {
    const found = options.filter((option) => fits(option, wanted))
    // Two of one name, one of them out of use: the other is meant.
    const active = found.filter((option) => option.active)
    if (found.length > 0) return active.length > 0 ? active : found
  }
  return []
}
