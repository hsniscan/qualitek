import { foldKey, textToKeep } from '@qualitek/engine/records'
import type { CompareAnswer } from '../api/imports-schema.ts'
import type { FileCell } from './file-cell.ts'
import type { ChangedCell } from './groups.ts'
import type { LeftCell, LeftCode } from './sheet-work.ts'
import type { ImportTarget } from './targets.ts'

// What the file has in a cell and the field does not take: it is written as it stands and shown red (decision 0034
// §4a). Which fields can hold such a text the server says (`mayHoldText`); here is only what has to be known before it
// is asked. Pure, and knows no type by name.

/** A cell that is written as the text it is. */
export interface RedCell extends LeftCell {
  /** It does not fit, or nothing is known under it. */
  readonly code: LeftCode
}
/** The codes of cells there is nothing to write of. */
const NOTHING_TO_WRITE: ReadonlySet<string> = new Set(['no_value'])

export function mayStandAsText({ rule, key, spot }: ImportTarget): boolean {
  if (key !== undefined || spot === null || rule.type === 'party') return false
  if (rule.type === 'text' || rule.type === 'long_text') return rule.pattern !== undefined
  // A link that has no places, and one inside a group.
  const isOpenList = spot.many === true && spot.slot === undefined
  return spot.link !== true || (!isOpenList && spot.item === undefined)
}

/** The links of an answer by one id each: of a list of links the first, which says that there is one. */
export const firstLinks = (links: CompareAnswer['links']): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(links).flatMap(([path, to]) => {
      const first = [to].flat()[0]
      return first === undefined ? [] : [[path, first]]
    }),
  )

const isOpenList = ({ spot }: ImportTarget): boolean =>
  spot?.link === true && spot.many === true && spot.slot === undefined

/**
 * The answer without what the page has no words for yet (8-7d-2): a text that stands in a list of links, the parts of its
 * cell that are asked about one by one, and the links that would take the place of a text which names more. Each such cell
 * is listed whole as one that is not written.
 */
export function withoutListTexts(
  answer: CompareAnswer,
  targets: readonly ImportTarget[],
  textOf: (path: string) => string,
): CompareAnswer {
  const lists = new Set(targets.filter(isOpenList).map(({ path }) => path))
  if (lists.size === 0) return answer
  const isPart = ({ path, text }: CompareAnswer['many'][number]): boolean =>
    lists.has(path) && foldKey(text) !== foldKey(textOf(path))
  const isLeft = ({ path, next, drops }: ChangedCell): boolean =>
    lists.has(path) && (drops !== undefined || (next !== null && 'text' in next))
  const cells = answer.is === 'differs' ? answer.cells : []
  const left = new Set(
    [...answer.many.filter(isPart), ...cells.filter(isLeft)].map((one) => one.path),
  )
  if (left.size === 0) return answer
  const told = {
    ...answer,
    texts: Object.fromEntries(Object.entries(answer.texts).filter(([path]) => !left.has(path))),
    many: answer.many.filter(({ path }) => !left.has(path)),
    kept: [...answer.kept, ...[...left].map((path) => ({ path, text: textOf(path) }))],
  }
  if (told.is !== 'differs') return told
  const { formerKey, cells: all, locked, ...same } = told
  const others = all.filter(({ path }) => !left.has(path))
  return others.length + locked.length + told.many.length === 0
    ? { ...same, is: 'same' }
    : { ...told, cells: others, formerKey }
}

/** Excel writes a day alone with the hour of midnight. */
const withoutMidnight = (text: string): string => text.replace(/ 00:00:00(?:\.0+)?$/u, '')

/** What is sent of a cell that could not be read; null: not even its text can stand there. */
export function textOfCell(cell: FileCell, text: string, target: ImportTarget): string | null {
  if (cell.kind !== 'problem' || NOTHING_TO_WRITE.has(cell.code)) return null
  return mayStandAsText(target) ? textToKeep(withoutMidnight(text)) : null
}

/** What a new record gets as text, by path: also what fits several records and nobody has chosen of. */
export function textsOfNew(
  { texts, many }: Pick<CompareAnswer, 'texts' | 'many'>,
  targets: readonly ImportTarget[],
): Readonly<Record<string, string>> {
  // Most rows have none, and this is asked of every one.
  if (many.length === 0 && Object.keys(texts).length === 0) return {}
  const all = { ...texts, ...Object.fromEntries(many.map(({ path, text }) => [path, text])) }
  const found = targets.flatMap((target): readonly (readonly [string, string])[] => {
    const text = Object.hasOwn(all, target.path) ? all[target.path] : undefined
    if (text === undefined || target.only === 'update' || !mayStandAsText(target)) return []
    const kept = textToKeep(text)
    return kept === null ? [] : [[target.path, kept]]
  })
  return Object.fromEntries(found)
}
