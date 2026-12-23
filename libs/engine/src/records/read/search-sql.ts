/**
 * Finding records by a part of their number (decision 0019 §1), as numbers are compared: small and capital letters, the
 * Turkish letters i and every dash are alike. What a person reads is looked for: 'ISO-1 / SP01' finds what is kept as
 * 'ISO-1|SP01'. A company in a key is not looked for: the name that is shown does not stand there, and of an earlier
 * key it may be one the person is not told (previousKeys).
 */
import { sql } from '@qualitek/db/query'
import type { RawBuilder } from '@qualitek/db/query'
import { column, inProject, inSet, NEVER } from '../../access/sql-parts.ts'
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

/** Whether a key of the type can name a party, also through the record it stands on. */
function namesParty(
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

/** The folded key without its companies; what stands before one stays. */
const withoutParties = (key: Fragment): RawBuilder<string> =>
  sql<string>`regexp_replace(${key}, ${sql.lit('(^|[|])@([^|\\\\]|\\\\.)*')}, ${sql.lit('\\1')}, 'g')`

const LETTER_OF_PATTERN = /[\\^$.|?*+()[\]{}]/gu
const literally = (text: string): string => text.replace(LETTER_OF_PATTERN, '\\$&')

/** What may stand in the middle of a part: only at its start an '@' is escaped. */
const within = (text: string): string => text.replace(/[\\|]/gu, '\\$&')

/** Parts that are asked for one after the other may have empty ones between them, which nobody sees. */
const partsPattern = ([first = '', ...rest]: readonly string[]): string =>
  [within(first), ...rest.map(escapedPart)].map(literally).join('[|]+')

/**
 * A bar at an end is the one between two parts, typed or cut out with only one of them: 'ISO-1 /' finds 'ISO-1|SP01'
 * and not 'ISO-10|SP01'.
 */
const partsIn = (asked: string): readonly string[] =>
  asked.replace(/^\/ /u, BETWEEN).replace(/ \/$/u, BETWEEN).split(BETWEEN)

/** Null: nothing is looked for. */
export function keySearch(models: CompiledRecords, type: string, text: string): KeySearch | null {
  const asked = foldKey(withoutJoiners(cleanText(text))).replace(/ {2,}/gu, ' ')
  if (asked === '') return null
  const model = models.types.get(type)
  // records without a key are not called by their id
  if (model === undefined || model.key.length === 0)
    return { now: () => NEVER, before: () => NEVER }
  const parts = partsIn(asked)
  const isIn = (key: Fragment): Condition => {
    const whole = sql<boolean>`strpos(${key}, ${within(asked)}::text) > 0`
    return parts.length === 1
      ? whole
      : sql<boolean>`(${whole} or ${key} ~ ${partsPattern(parts)}::text)`
  }
  const hasParty = namesParty(models, model)
  return {
    now: (row) => {
      const key = column(row, 'key_match')
      return isIn(hasParty ? withoutParties(key) : key)
    },
    before: (key) => isIn(withoutParties(foldedText(key))),
  }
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
