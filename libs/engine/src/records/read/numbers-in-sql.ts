/**
 * Finding records by whole numbers, many at once (resolve.ts). A key is stored in parts and shown as one text, and a text
 * does not say where its parts end: "A / B" is two of them, or one with a stroke in it. So both are compared without
 * whatever may stand between two parts. Every record whose name is the text is among those found this way, and a few
 * others may be: whoever asks compares the names themselves.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { inProject } from '../../access/sql-parts.ts'
import type { Condition, Fragment, InProject } from '../../access/sql-parts.ts'
import { escapedPart } from '../model/key.ts'
import type { CompiledRecords, RecordModel } from '../model/types.ts'
import { foldedText } from './condition-sql.ts'
import type { PartyName } from './parties.ts'
import { foldedKey, lookedFor, namesParty, withoutParties } from './search-sql.ts'

/** What a key is escaped with and joined by, and what stands between its parts when it is shown. */
const JOINTS = '\\|@/ '
const JOINT = /[\\|@/ ]/gu

/** `text`: as `lookedFor` gives it. */
export const looseName = (text: string): string => text.replace(JOINT, '')
const loose = (text: Fragment): Fragment => sql`translate(${text}, ${sql.lit(JOINTS)}, '')`

/** A stored key with the names of its companies in it. The bar before it keeps an empty first part from being skipped. */
const withNames = (key: Fragment, names: string): Fragment => sql`(
  select string_agg(case when left(p.part[1], 1) = '@'
                         then coalesce(${names}::jsonb ->> substr(p.part[1], 2), '?') else p.part[1] end, '' order by p.n)
    from regexp_matches('|' || ${key}, ${sql.lit('[|]((?:[^|\\\\]|\\\\.)*)')}, 'g') with ordinality p (part, n))`

export interface Numbers {
  /** Whether the name of the record is one of them, with its companies or without. */
  readonly ofRow: (row: string) => Condition
  /** `key`: one a record had before, as it is stored. */
  readonly ofOldKey: (key: Fragment) => Condition
}

/** `names`: of looseName. */
export async function numbersAmong(
  tx: ScopedDb,
  models: CompiledRecords,
  model: RecordModel,
  names: readonly string[],
  at: InProject,
): Promise<Numbers> {
  const isAsked = (text: Fragment): Condition =>
    sql<boolean>`${loose(text)} = any (${names}::text[])`
  if (!namesParty(models, model))
    return {
      ofRow: (row) => isAsked(sql.ref(`${row}.key_match`)),
      ofOldKey: (key) => isAsked(foldedKey(key)),
    }
  const { rows } = await sql<PartyName>`
    select p.id, p.key, p.name from party p where ${inProject('p', at)}`.execute(tx)
  const parties = JSON.stringify(
    Object.fromEntries(rows.map(({ key, name }) => [escapedPart(key), lookedFor(name)])),
  )
  // the keys of other types stand among the old ones, and to look for the names in each takes ten times as long
  const isNamed = (
    key: Fragment,
  ): Condition => sql<boolean>`(${isAsked(foldedKey(withoutParties(key)))}
    or case when strpos(${key}, '@') > 0 then ${isAsked(foldedText(withNames(key, parties)))} else false end)`
  return { ofRow: (row) => isNamed(sql.ref(`${row}.key`)), ofOldKey: isNamed }
}
