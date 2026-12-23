/**
 * What hangs on a record whose key or whose ground changes (decision 0019 §3, "Bağın anahtarı değişince"; §2, "Bağlar
 * birbiriyle uyuşur"): the records whose key goes through it, link after link, and those that point to it and to what
 * it stands on. They are found without a look at the rights of the person: whoever renames a record renames it for all.
 *
 * One table at a time, each with a list of ids, and put together here. In one statement the database looks every row up
 * by itself, and while it takes the project for a small one, as after a large import, it reads all of the project for
 * each of them: a thousand renamed records took 16 seconds. How many statements there are hangs on the definition: two
 * for each link a key goes through.
 */
import type { JsonObject } from '@qualitek/definition'
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { both, inProject, isLive } from '../../access/sql-parts.ts'
import { LIMITS } from '../model/limits.ts'
import type { CompiledRecords, KeyUse } from '../model/types.ts'
import { singleFields } from './agree.ts'
import { baseOf } from './facts.ts'
import type { RecordWriter } from './writer.ts'

/** A record of the request: its type is known before it is read. */
export interface TypedId {
  readonly id: string
  readonly type: string
}

interface Link {
  readonly from: string
  readonly to: string
  readonly field: string
}

interface KeyLink {
  readonly field: string
  readonly target: string
}

/** A record with what its key is made of. */
export interface Keyed extends TypedId {
  readonly key: string
  readonly data: JsonObject
  /** Those of the links its key goes through that are there. */
  readonly links: readonly KeyLink[]
}

/** Too many to be written at once; null in the place of a list: how many there are is not counted. */
const isTooMany = (all: { readonly length: number }): boolean => all.length > LIMITS.dependents

/** Live links of these fields, to the records or from them; of those to them not more than one too many. */
async function linksOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  end: 'to_id' | 'from_id',
  ids: readonly string[],
  fields: Iterable<string>,
): Promise<readonly Link[]> {
  const names = [...new Set(fields)]
  if (ids.length === 0 || names.length === 0) return []
  const { rows } = await sql<Link>`
    select l.from_id as "from", l.to_id as "to", l.field from record_link l
     where ${sql.ref(`l.${end}`)} = any (${ids}::uuid[]) and l.field = any (${names}::text[])
       and ${both(inProject('l', at), isLive('l'))}
     ${end === 'to_id' ? sql`limit ${LIMITS.dependents + 1}` : sql``}`.execute(tx)
  return rows
}

/** The type of each of the records that is not deleted. */
async function typesOf(
  tx: ScopedDb,
  { at }: RecordWriter,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  if (ids.length === 0) return new Map()
  const { rows } = await sql<TypedId>`
    select r.id, r.type from record r
     where r.id = any (${ids}::uuid[]) and ${both(inProject('r', at), isLive('r'))}`.execute(tx)
  return new Map(rows.map(({ id, type }) => [id, type]))
}

/** Of types whose keys can be worked out; the others of a definition are not written either. */
const usesOf = ({ keyUses, keyOrder }: CompiledRecords, type: string): readonly KeyUse[] =>
  (keyUses.get(type) ?? []).filter((use) => keyOrder.includes(use.type))

/**
 * The ids of everything whose key goes through one of the records, however far; null: there are too many. One of the
 * records is among them only when it hangs on another one: when its own change is refused, its key follows that one all
 * the same.
 */
export async function dependentIds(
  tx: ScopedDb,
  writer: RecordWriter,
  roots: readonly TypedId[],
): Promise<readonly string[] | null> {
  const found = new Set<string>()
  const walked = new Set(roots.map(({ id }) => id))
  let level = new Map(roots.map(({ id, type }) => [id, type]))
  // the links of keys never go in a circle (compile-key.ts), so this comes to an end
  while (level.size > 0) {
    const used = [...level].filter(([, type]) => usesOf(writer.models, type).length > 0)
    const fields = used.flatMap(([, type]) => usesOf(writer.models, type).map((use) => use.field))
    const ids = used.map(([id]) => id)
    const links = await linksOf(tx, writer, 'to_id', ids, fields)
    if (isTooMany(links)) return null
    const types = await typesOf(tx, writer, [...new Set(links.map(({ from }) => from))])
    const next = new Map<string, string>()
    for (const { from, to, field } of links) {
      const [user, target] = [types.get(from), level.get(to) ?? '']
      const uses = usesOf(writer.models, target)
      if (user === undefined || !uses.some((use) => use.type === user && use.field === field))
        continue
      found.add(from)
      if (!walked.has(from)) next.set(from, user)
      walked.add(from)
    }
    if (isTooMany([...found])) return null
    level = next
  }
  return [...found]
}

/** The records with what their keys are made of. */
export async function readKeyed(
  tx: ScopedDb,
  writer: RecordWriter,
  ids: readonly string[],
): Promise<readonly Keyed[]> {
  if (ids.length === 0) return []
  const { rows } = await sql<Omit<Keyed, 'links'>>`
    select r.id, r.type, r.key, r.data from record r
     where r.id = any (${ids}::uuid[]) and ${both(inProject('r', writer.at), isLive('r'))}
     order by r.id`.execute(tx)
  const fields = [...new Set(rows.map(({ type }) => type))].flatMap((type) =>
    (writer.models.types.get(type)?.key ?? []).flatMap(({ field, as }) =>
      as === 'link' ? [field] : [],
    ),
  )
  const links = Map.groupBy(await linksOf(tx, writer, 'from_id', ids, fields), ({ from }) => from)
  return rows.map((row) => ({
    ...row,
    links: (links.get(row.id) ?? []).map(({ field, to }) => ({ field, target: to })),
  }))
}

/** Records of `type` point with `field` to one that stands on what their fields `beside` point to as well. */
interface Pair {
  readonly target: string
  readonly type: string
  readonly field: string
  readonly beside: readonly string[]
}

const made = new WeakMap<CompiledRecords, readonly Pair[]>()

/** The links of a definition that have to say the same (agree.ts). */
function pairsOf(models: CompiledRecords): readonly Pair[] {
  const known = made.get(models)
  if (known !== undefined) return known
  const pairs = [...models.types.values()].flatMap((model) => {
    const single = singleFields(model)
    return single.flatMap(({ field, to }): Pair[] => {
      const base = baseOf(models.types.get(to))
      const beside = single.filter((one) => one.field !== field && one.to === base?.to)
      if (base === null || beside.length === 0) return []
      return [{ target: to, type: model.id, field, beside: beside.map((one) => one.field) }]
    })
  })
  made.set(models, pairs)
  return pairs
}

/** A record that points to one that is put on another ground. */
export interface Beside {
  readonly id: string
  /** Its link to that record. */
  readonly field: string
  readonly target: string
  /** What its other links point to that have to say the same. */
  readonly beside: readonly string[]
}

/** Null: there are too many. */
export async function readBeside(
  tx: ScopedDb,
  writer: RecordWriter,
  moved: readonly TypedId[],
): Promise<readonly Beside[] | null> {
  const typeOf = new Map(moved.map(({ id, type }) => [id, type]))
  const types = new Set(typeOf.values())
  const pairs = pairsOf(writer.models).filter(({ target }) => types.has(target))
  const fields = pairs.map(({ field }) => field)
  const links = await linksOf(tx, writer, 'to_id', [...typeOf.keys()], fields)
  if (isTooMany(links)) return null
  const users = await typesOf(tx, writer, [...new Set(links.map(({ from }) => from))])
  const others = await linksOf(
    ...([tx, writer, 'from_id', [...users.keys()]] as const),
    pairs.flatMap(({ beside }) => beside),
  )
  const besides = Map.groupBy(others, ({ from }) => from)
  return links.flatMap(({ from, to, field }): Beside[] => {
    const pair = pairs.find(
      (one) => one.target === typeOf.get(to) && one.type === users.get(from) && one.field === field,
    )
    if (pair === undefined) return []
    const beside = (besides.get(from) ?? []).filter((link) => pair.beside.includes(link.field))
    return [{ id: from, field, target: to, beside: beside.map((link) => link.to) }]
  })
}
