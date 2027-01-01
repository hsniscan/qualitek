/**
 * Which records a text may mean, for the person to choose among them. What a text means where it means one thing is said
 * by resolve.ts; the names are compared here as it compares them, but a number a record had before finds nothing.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { coversRow } from '../../access/row-filter.ts'
import { both, existing, filterColumns } from '../../access/sql-parts.ts'
import { shortKey } from '../model/key.ts'
import type { LinkField } from '../model/types.ts'
import type { RecordReader } from './load.ts'
import { bareName, linkLabel, partiesInKey } from './names.ts'
import { looseName, numbersAmong } from './numbers-in-sql.ts'
import { partiesBy } from './parties.ts'
import { lookedFor } from './search-sql.ts'

export interface CalledAsked {
  readonly text: string
  /** Key of what the record has to stand on, as the rest of the row says; null: the row does not say. */
  readonly ground: string | null
}

export const compared = (name: string | null): string =>
  name === null ? '' : lookedFor(name).replace(/ ?\/ ?/gu, '/')

/**
 * For each text the ids of the records the person sees that are called so, in the order of their numbers. A name is
 * compared in several ways, from the whole number to the number without its company. `first`: by the first way that finds
 * any. `all`: by every way, for whoever has to hear of each record the text may mean.
 */
export async function recordsCalled(
  tx: ScopedDb,
  { access, models, at }: Pick<RecordReader, 'access' | 'models' | 'at'>,
  field: LinkField,
  asked: readonly CalledAsked[],
  by: 'first' | 'all',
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
    if (name === '') return []
    const isCalled =
      (way: (key: string) => string | null) =>
      ({ key }: { readonly key: string }): boolean =>
        compared(way(key)) === name
    const found =
      by === 'all'
        ? fits.filter((row) => ways.some((way) => isCalled(way)(row)))
        : (ways.map((way) => fits.filter(isCalled(way))).find((some) => some.length > 0) ?? [])
    return found.map(({ id }) => id)
  })
}
