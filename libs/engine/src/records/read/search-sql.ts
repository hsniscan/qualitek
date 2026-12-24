/**
 * Finding records by a part of their number (decision 0019 §1), as numbers are compared: small and capital letters, the
 * Turkish letters i and every dash are alike. What a person reads is looked for: 'ISO-1 / SP01' finds what is kept as
 * 'ISO-1|SP01'. A company in a key is not looked for: the name that is shown does not stand there, and of an earlier
 * key it may be one the person is not told (previousKeys).
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { both, column, inProject, inSet, NEVER } from '../../access/sql-parts.ts'
import type { Condition, Fragment, InProject } from '../../access/sql-parts.ts'
import { foldKey } from '../model/fold.ts'
import { BETWEEN, escapedPart } from '../model/key.ts'
import { cleanText, withoutJoiners } from '../model/text.ts'
import type { CompiledRecords, RecordModel } from '../model/types.ts'
import { foldedText } from './condition-sql.ts'

export interface KeySearch {
  /** The key the record has now. */
  readonly now: (row: string) => Condition
  /** `key`: one it had before, as it is stored. */
  readonly before: (key: Fragment) => Condition
}
export interface NumberSearch extends KeySearch {
  /** The same of the whole number and not of a part of it; whatever it is true of, `KeySearch` finds as well. */
  readonly whole: KeySearch
}

/** A text as it is compared with the number of a record, or with the name of a company in it. */
export const lookedFor = (text: string): string =>
  foldKey(withoutJoiners(cleanText(text))).replace(/ {2,}/gu, ' ')

/** Whether a key of the type can name a party, also through the record it stands on. */
export function namesParty(
  models: CompiledRecords,
  { id, key, fields }: RecordModel,
  seen: readonly string[] = [],
): boolean {
  return key.some(({ field, as }) => {
    if (as !== 'link') return as === 'party'
    const link = fields.get(field)
    const target = link?.type === 'link' ? models.types.get(link.to) : undefined
    return target !== undefined && !seen.includes(id) && namesParty(models, target, [...seen, id])
  })
}

/**
 * The key without its companies; what stands before one stays. Few keys name one: the others are left alone. An escaped
 * sign is taken whole, so that a bar inside a number begins no part.
 */
export const withoutParties = (key: Fragment): RawBuilder<string> => sql<string>`
  case when strpos(${key}, '@') = 0 then ${key}
       else regexp_replace(${key}, ${sql.lit('(\\\\.)|(^|[|])@([^|\\\\]|\\\\.)*')}, ${sql.lit('\\1\\2')}, 'g') end`

/**
 * A key a record had, folded; today's stands folded in its row. Nearly every number is plain ASCII, for which the small
 * letters are all there is to it: the table of letters takes five times as long, and there are as many old keys as there
 * were changes.
 */
export const foldedKey = (key: Fragment): Fragment => sql`
  case when octet_length(${key}) = char_length(${key}) then lower(${key} collate "C") else ${foldedText(key)} end`

const LETTER_OF_PATTERN = /[\\^$.|?*+()[\]{}]/gu
const literally = (text: string): string => text.replace(LETTER_OF_PATTERN, '\\$&')

/** What may stand in the middle of a part: only at its start an '@' is escaped. */
const within = (text: string): string => text.replace(/[\\|]/gu, '\\$&')

/** Parts that are asked for one after the other may have empty ones between them, which nobody sees. */
const partsPattern = ([first = '', ...rest]: readonly string[]): string =>
  [within(first), ...rest.map(escapedPart)].map(literally).join('[|]+')

/** The same of a whole key, which may begin and end with empty parts; its text is one part or several. */
function wholePattern(asked: string, parts: readonly string[]): string {
  const [one, several] = [[asked], parts].map((all) =>
    all.map(escapedPart).map(literally).join('[|]+'),
  )
  return `^[|]*(${one ?? ''}|${several ?? ''})[|]*$`
}

/**
 * A bar at an end is the one between two parts, typed or cut out with only one of them: 'ISO-1 /' finds 'ISO-1|SP01'
 * and not 'ISO-10|SP01'.
 */
const partsIn = (asked: string): readonly string[] =>
  asked.replace(/^\/ /u, BETWEEN).replace(/ \/$/u, BETWEEN).split(BETWEEN)

/** Null: nothing is looked for. */
export function keySearch(
  models: CompiledRecords,
  type: string,
  text: string,
): NumberSearch | null {
  const asked = lookedFor(text)
  if (asked === '') return null
  const model = models.types.get(type)
  // records without a key are not called by their id
  if (model === undefined || model.key.length === 0) {
    const nothing = { now: () => NEVER, before: () => NEVER }
    return { ...nothing, whole: nothing }
  }
  const parts = partsIn(asked)
  const isIn = (key: Fragment): Condition => {
    const whole = sql<boolean>`strpos(${key}, ${within(asked)}::text) > 0`
    return parts.length === 1
      ? whole
      : sql<boolean>`(${whole} or ${key} ~ ${partsPattern(parts)}::text)`
  }
  // what takes less time than the pattern comes first, and leaves few numbers for it
  const mayBeWhole = (key: Fragment): Condition =>
    parts.length === 1
      ? sql<boolean>`btrim(${key}, '|') = ${escapedPart(asked).replace(/^[|]+|[|]+$/gu, '')}::text`
      : isIn(key)
  const isWhole = (key: Fragment): Condition =>
    both(mayBeWhole(key), sql<boolean>`${key} ~ ${wholePattern(asked, parts)}::text`)
  const hasParty = namesParty(models, model)
  const searchBy = (test: (key: Fragment) => Condition): KeySearch => ({
    now: (row) => {
      const key = column(row, 'key_match')
      return test(hasParty ? withoutParties(key) : key)
    },
    before: (key) => test(foldedKey(withoutParties(key))),
  })
  return { ...searchBy(isIn), whole: searchBy(isWhole) }
}

/** Whether the number of the row, or one it had, has the text in it. */
export function foundByKey(
  row: string,
  { now, before }: KeySearch,
  hasHistory: boolean,
  at: InProject,
): Condition {
  if (!hasHistory) return now(row)
  const earlier = sql`select h.record_id from record_key_history h
    where ${inProject('h', at)} and ${before(sql`h.old_key`)}`
  return sql<boolean>`(${now(row)} or ${inSet(column(row, 'id'), earlier)})`
}
