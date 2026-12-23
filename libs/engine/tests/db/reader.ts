/**
 * Reads records with the parts of the access layer alone: the row filter, the links with the marks of their targets,
 * the projection. The values are put into the row as they stand, whatever their field is, so that a test can look for
 * what must not come out. The record functions themselves (records/read) have their own tests, records-read*.
 */
import { sql } from '@qualitek/db/query'
import type { ScopedDb } from '@qualitek/db/query'
import { createProjector } from '../../src/access/project.ts'
import type { ProjectedRecord } from '../../src/access/project.ts'
import { Told } from '../../src/access/told.ts'
import { queryPath, rowFilter, valueQuery } from '../../src/index.ts'
import type { Access, RecordStore } from '../../src/index.ts'
import { rowsOf } from './world.ts'
import type { Json, World } from './world.ts'

interface Row {
  readonly id: string
  readonly key: string
  readonly version: number
  readonly data: Json
  readonly marks: unknown
}
interface LinkRow extends Row {
  readonly from_id: string
  readonly through: Json | null
}

/** Fields of the tests are kept as they are named, in `data`. */
export const STORE: RecordStore = {
  value: (alias, step) => sql<string | null>`${sql.ref(`${alias}.data`)} ->> ${step.path}`,
  linked: (alias) => sql<string | null>`${sql.ref(`${alias}.key`)}`,
  type: sql`text`,
  linkField: (step) => step.path,
}

/** A person and a party as they are told: named after the text that stands in the field, for a test to look for. */
function valuesOf(access: Access, type: string, data: Json): Json {
  const fields = access.compiled.types.get(type)?.fields
  const isId = (name: string): boolean => {
    const holds = fields?.get(name)?.holds
    return holds === 'person' || holds === 'party'
  }
  return Object.fromEntries(
    Object.entries(data).map(([name, value]) => [
      name,
      isId(name) && typeof value === 'string' ? new Told({ id: value, name: value }) : value,
    ]),
  )
}

async function linkValues(
  tx: ScopedDb,
  world: World,
  access: Access,
  field: { readonly name: string; readonly to: string },
  ids: readonly string[],
): Promise<ReadonlyMap<string, readonly object[]>> {
  const grant = access.reference(field.to)
  // who may see no record of the type still learns that there is one
  const targets = grant && rowFilter(grant, world)
  const rows = await rowsOf<LinkRow>(
    tx,
    sql`select l.from_id, l.through, t.id, t.key, t.version, t.data,
               ${targets === null ? sql`null` : targets.marks('t')} as marks
          from record_link l join record t on t.id = l.to_id
         where l.from_id = any (${ids}::uuid[]) and l.field = ${field.name} and l.deleted_at is null
           and ${targets === null ? sql`true` : targets.exists('t')}
         order by l.position, l.id`,
  )
  const cells = rows.map(({ from_id, through, id, key, data, marks }) => ({
    from_id,
    cell: {
      ...{
        id,
        key,
        values: valuesOf(access, field.to, data),
        ...(through === null ? {} : { through }),
      },
      marks: targets === null ? null : targets.marksOf(marks, id),
    },
  }))
  return new Map(
    [...Map.groupBy(cells, (c) => c.from_id)].map(([id, all]) => [id, all.map(({ cell }) => cell)]),
  )
}

/** The records of a type the person is given, in the order of their keys; none when they may not read it. */
export async function readRecords(
  tx: ScopedDb,
  world: World,
  access: Access,
  type: string,
): Promise<readonly ProjectedRecord[]> {
  const grant = access.record(type, 'read')
  if (grant === null) return []
  const filter = rowFilter(grant, world)
  const rows = await rowsOf<Row>(
    tx,
    sql`select r.id, r.key, r.version, r.data, ${filter.marks('r')} as marks from record r
         where ${filter.covers('r')} order by r.key`,
  )
  const fields = [...(access.compiled.types.get(type)?.fields ?? [])]
  const links = new Map<string, ReadonlyMap<string, readonly object[]>>()
  const ids = rows.map(({ id }) => id)
  for (const [name, { kind, to }] of fields)
    if (kind === 'link' && to !== undefined)
      links.set(name, await linkValues(tx, world, access, { name, to }, ids))
  const project = createProjector(access, grant)
  return rows.flatMap(({ id, key, version, data, marks }) => {
    const linked = Object.fromEntries([...links].map(([name, all]) => [name, all.get(id) ?? []]))
    const row = { id, key, version, values: { ...valuesOf(access, type, data), ...linked } }
    return project(row, filter.marksOf(marks, id)) ?? []
  })
}

type Ask =
  | { readonly is: string }
  | { readonly startsWith: string }
  | { readonly empty: true }
  | { readonly sorted: true }

/** The keys of a list filtered or sorted by a path; null when the path is an unknown field for this person. */
export async function askList(
  tx: ScopedDb,
  world: World,
  access: Access,
  [type, path]: readonly [string, string],
  ask: Ask,
): Promise<readonly string[] | null> {
  const grant = access.record(type, 'read')
  const steps = grant && queryPath(access, grant, path)
  if (grant === null || steps === null) return null
  const rows = rowFilter(grant, world)
  const value = valueQuery(steps, world, STORE)
  const condition = (): ReturnType<typeof value.empty> => {
    if ('is' in ask) return value.some('r', (v) => sql<boolean>`${v} = ${ask.is}`)
    if ('startsWith' in ask)
      return value.some('r', (v) => sql<boolean>`starts_with(${v}, ${ask.startsWith})`)
    return 'empty' in ask ? value.empty('r') : sql<boolean>`true`
  }
  const by = 'sorted' in ask ? sql`${value.value('r')} nulls last, r.key` : sql`r.key`
  const found = await rowsOf<{ key: string }>(
    tx,
    sql`select r.key from record r where ${rows.covers('r')} and ${condition()} order by ${by}`,
  )
  return found.map(({ key }) => key)
}
