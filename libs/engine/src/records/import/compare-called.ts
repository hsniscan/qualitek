/**
 * Which records a text of a file may mean, for the person to choose among them, and what a column names that only stands
 * in the number (a person need not be allowed to write it to find their own records by it). What a text means where it
 * means one thing is said by read/resolve.ts; the names are compared here as it compares them.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { coversRow } from '../../access/row-filter.ts'
import { both, existing, filterColumns, inProject } from '../../access/sql-parts.ts'
import { shortKey } from '../model/key.ts'
import type { LinkField, RecordField } from '../model/types.ts'
import { bareName, linkLabel, partiesInKey } from '../read/names.ts'
import { looseName, numbersAmong } from '../read/numbers-in-sql.ts'
import { partiesBy } from '../read/parties.ts'
import { lookedFor } from '../read/search-sql.ts'
import type { RecordWriter } from '../write/writer.ts'

export interface CalledAsked {
  readonly text: string
  /** Key of what the record has to stand on, as the rest of the row says; null: the row does not say. */
  readonly ground: string | null
}

const compared = (name: string | null): string =>
  name === null ? '' : lookedFor(name).replace(/ ?\/ ?/gu, '/')

async function recordsCalled(
  tx: ScopedDb,
  { access, models, at }: RecordWriter,
  field: LinkField,
  asked: readonly CalledAsked[],
): Promise<readonly (readonly string[])[]> {
  const [seen, model] = [access.reference(field.to), models.types.get(field.to)]
  if (seen === null || model === undefined || model.key.length === 0) return asked.map(() => [])
  const names = asked.flatMap(({ text, ground }) => {
    const own = looseName(lookedFor(text))
    return [own, ...(ground === null ? [] : [looseName(lookedFor(bareName(ground))) + own])]
  })
  const numbers = await numbersAmong(tx, models, model, [...new Set(names)], at)
  const { rows } = await sql<{ id: string; key: string }>`
    with f as materialized (
      select ${filterColumns('r')}, r.key from record r
       where ${both(existing('r', seen.type, at), numbers.ofRow('r'))})
    select f.id, f.key from f where ${coversRow(seen, 'f', at)} order by f.key, f.id`.execute(tx)
  const parties = await partiesBy(
    tx,
    'key',
    rows.flatMap(({ key }) => partiesInKey(key)),
    at,
  )
  return asked.map(({ text, ground }) => {
    const name = compared(text)
    const fits = rows.filter(({ key }) => ground === null || shortKey(key, [ground]) !== key)
    const beside = ground === null ? [] : [ground]
    const ways = [
      (key: string) => linkLabel(model, key, [], parties),
      (key: string) => linkLabel(model, key, beside, parties),
      (key: string) => bareName(key),
      (key: string) => bareName(shortKey(key, beside)),
    ]
    for (const way of ways) {
      const ids = fits.filter(({ key }) => compared(way(key)) === name).map(({ id }) => id)
      if (name !== '' && ids.length > 0) return ids
    }
    return []
  })
}

async function partiesCalled(
  tx: ScopedDb,
  { at }: RecordWriter,
  asked: readonly CalledAsked[],
): Promise<readonly (readonly string[])[]> {
  const { rows } = await sql<{ id: string; name: string }>`
    select p.id, p.name from party p where ${inProject('p', at)} order by p.name, p.id`.execute(tx)
  return asked.map(({ text }) =>
    rows.filter(({ name }) => compared(name) === compared(text)).map(({ id }) => id),
  )
}

/** For each text the ids of those the person sees that are called so. */
export const called = (
  tx: ScopedDb,
  writer: RecordWriter,
  field: RecordField,
  asked: readonly CalledAsked[],
): Promise<readonly (readonly string[])[]> =>
  field.type === 'link' ? recordsCalled(tx, writer, field, asked) : partiesCalled(tx, writer, asked)
