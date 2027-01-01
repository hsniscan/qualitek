/**
 * What has to hold in a project whoever wrote what (decision 0019, "Testler"): looked up as the owner, without the code
 * that wrote it, apart from the keys, which are worked out again from what is stored.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type pg from 'pg'
import { buildKey, readChange } from '../../src/index.ts'
import type { CompiledRecords } from '../../src/index.ts'
import { MODELS } from './write-world.ts'
import type { WriteProject } from './write-world.ts'

interface StoredLink {
  readonly id: string
  readonly from_id: string
  readonly field: string
  readonly to_id: string
  readonly position: number
  readonly through: JsonObject | null
}
interface StoredRow {
  readonly id: string
  readonly record_id: string
  readonly field: string
  readonly row_key: string
  readonly position: number
  readonly data: JsonObject
}
interface StoredRecord {
  readonly id: string
  readonly type: string
  readonly key: string
  readonly data: JsonObject
  readonly version: number
  readonly party_id: string | null
}
export type WholeRecord = StoredRecord & {
  readonly links: readonly StoredLink[]
  readonly rows: readonly StoredRow[]
}

async function wholeRecords(
  owner: pg.Client,
  where: 'id' | 'project_id',
  value: string,
): Promise<readonly WholeRecord[]> {
  const ask = async <T>(text: string): Promise<readonly T[]> =>
    (await owner.query(text, [value])).rows as T[]
  const records = await ask<StoredRecord>(
    `select r.* from record r where r.${where} = $1 and r.deleted_at is null order by r.type, r.key`,
  )
  const links = await ask<StoredLink>(
    `select l.* from record_link l join record r on r.id = l.from_id
      where r.${where} = $1 and l.deleted_at is null order by l.field, l.position, l.id`,
  )
  const rows = await ask<StoredRow>(
    `select w.* from record_row w join record r on r.id = w.record_id
      where r.${where} = $1 and w.deleted_at is null order by w.field, w.position`,
  )
  const [linksOf, rowsOf] = [
    Map.groupBy(links, ({ from_id }) => from_id),
    Map.groupBy(rows, ({ record_id }) => record_id),
  ]
  return records.map((r) => ({
    ...r,
    links: linksOf.get(r.id) ?? [],
    rows: rowsOf.get(r.id) ?? [],
  }))
}

export async function recordOf(owner: pg.Client, id: string): Promise<WholeRecord> {
  const [found] = await wholeRecords(owner, 'id', id)
  if (found === undefined) throw new Error(`no record ${id}`)
  return found
}

interface StoredWork {
  readonly id: string
  readonly record_id: string
  readonly party_id: string
}

interface StoredChange {
  readonly record_id: string
  readonly operation_id: string
  readonly path: string
  readonly item: string | null
  readonly link_id: string | null
  readonly old_value: JsonValue | null
  readonly new_value: JsonValue | null
}

/** The values of a record by the places the history has for them. */
type Values = ReadonlyMap<string, string>
const placeOf = (path: string, item: string | null, link: string | null): string =>
  [path, item ?? '', link ?? ''].join(' ')

/** The same text for the same value, whatever the order of its keys. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_k, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )

function storedValues(
  { type, data, links, rows }: WholeRecord,
  work: readonly StoredWork[],
  { types }: CompiledRecords,
): Values {
  const isGroup = (field: string): boolean => types.get(type)?.fields.get(field)?.type === 'group'
  const plain = Object.entries(data).flatMap(([field, value]): [string, unknown][] => {
    // texts that do not fit (decision 0034 §4a): 'day', 'crew[1]', 'item.part'; the group of an item is looked up
    if (field === '$text')
      return Object.entries(value as JsonObject).map(([key, text]): [string, unknown] => {
        const [head = '', part] = key.split('.')
        const [name = '', slot] = head.split(/[[\]]/u)
        const group = [...(types.get(type)?.fields ?? [])].find(
          ([, one]) => one.type === 'group' && one.items.has(head),
        )?.[0]
        return part === undefined
          ? [placeOf(`@text.${name}`, slot ?? null, null), text]
          : [placeOf(`@text.${group ?? ''}.${part}`, head, null), text]
      })
    // what somebody has approved (§4c there), by the key of the doubt
    if (field === '$ok')
      return Object.entries(value as JsonObject).map(([key, copy]): [string, unknown] => [
        placeOf(`@ok.${key}`, null, null),
        copy,
      ])
    if (!isGroup(field)) return [[placeOf(field, null, null), value]]
    return Object.entries(value as JsonObject).flatMap(([item, parts]) =>
      Object.entries(parts as JsonObject).map(([part, v]): [string, unknown] => [
        placeOf(`${field}.${part}`, item, null),
        v,
      ]),
    )
  })
  const linked = links.flatMap(({ id, field, to_id, position, through }): [string, unknown][] => [
    [placeOf(field, null, id), { id: to_id, position }],
    ...Object.entries(through ?? {}).map(([part, v]): [string, unknown] => [
      placeOf(`${field}.${part}`, null, id),
      v,
    ]),
  ])
  const cells = rows.flatMap(({ id, field, position, data: own }): [string, unknown][] => [
    [placeOf(field, id, null), { id, position }],
    ...Object.entries(own).map(([part, v]): [string, unknown] => [
      placeOf(`${field}.${part}`, id, null),
      v,
    ]),
  ])
  const given = work.map(({ id, party_id }): [string, unknown] => [
    ...([placeOf('@assigned_party', id, null), party_id] as const),
  ])
  const all = [
    [placeOf('@created', null, null), true] as const,
    ...[...plain, ...linked, ...cells, ...given],
  ]
  return new Map(all.map(([at, value]) => [at, stable(value)]))
}

/** The extra fields of a link, or the cells of a row: they stay with it when it ends, and nothing is written of them. */
const partsOf = (values: Values, { path, item, link_id }: StoredChange): readonly string[] => {
  const end = placeOf('', item, link_id)
  return (link_id === null && item === null) || path.startsWith('@')
    ? []
    : [...values.keys()].filter((at) => at.startsWith(`${path}.`) && at.endsWith(end))
}

/** Played back in the order of `seq`; a row that does not go on from the one before is told. */
function playedBack(changes: readonly StoredChange[]): { values: Values; wrong: string[] } {
  const values = new Map<string, string>()
  const put = new Map<string, Values>()
  const wrong: string[] = []
  for (const change of changes) {
    const { path, item, link_id, old_value, new_value } = change
    if (readChange({ path, item, linkId: link_id }) === null) wrong.push(`no such place: ${path}`)
    const at = placeOf(path, item, link_id)
    const before = values.get(at) ?? null
    const isFirstDeletion = path === '@deleted' && before === null && old_value === false
    if (!isFirstDeletion && before !== (old_value === null ? null : stable(old_value)))
      wrong.push(`old value: ${path}`)
    if (new_value === null) {
      values.delete(at)
      const parts = partsOf(values, change)
      put.set(at, new Map(parts.map((part) => [part, values.get(part) ?? ''])))
      for (const part of parts) values.delete(part)
    } else {
      values.set(at, stable(new_value))
      if (before === null) for (const [part, value] of put.get(at) ?? []) values.set(part, value)
    }
  }
  if (changes[0]?.path !== '@created') wrong.push('does not begin with @created')
  // of a record that was never deleted, and of one that came back, nothing is said of it
  if (values.get(DELETED) === 'false') values.delete(DELETED)
  return { values, wrong }
}

const DELETED = placeOf('@deleted', null, null)

const hasNull = (value: unknown): boolean =>
  value === null || (typeof value === 'object' && Object.values(value).some(hasNull))

const same = (a: Values, b: Values): boolean =>
  a.size === b.size && [...a].every(([at, value]) => b.get(at) === value)

function keyAgain(
  r: WholeRecord,
  byId: ReadonlyMap<string, WholeRecord>,
  parties: ReadonlyMap<string, string>,
  { types }: CompiledRecords,
): string {
  const model = types.get(r.type)
  if (model === undefined) return 'of no type'
  if (model.key.length === 0) return r.id
  const built = buildKey(model, {
    value: (field) => r.data[field],
    partyKey: (id) => parties.get(id) ?? '',
    targetKey: (field) => {
      const link = r.links.find((l) => l.field === field)
      return link === undefined ? null : (byId.get(link.to_id)?.key ?? 'of a dead end')
    },
  })
  return 'key' in built ? built.key : built.code
}

/** Every rule that does not hold, in words; none is as it should be. */
export async function brokenRules(
  owner: pg.Client,
  { projectId }: WriteProject,
  models: CompiledRecords = MODELS,
): Promise<readonly string[]> {
  const records = await wholeRecords(owner, 'project_id', projectId)
  const ask = async <T>(text: string): Promise<readonly T[]> =>
    (await owner.query(text, [projectId])).rows as T[]
  const changes = await ask<StoredChange>(
    'select * from record_change where project_id = $1 order by seq',
  )
  const parties = new Map(
    (await ask<{ id: string; key: string }>('select * from party where project_id = $1')).map(
      ({ id, key }) => [id, key],
    ),
  )
  const work = Map.groupBy(
    await ask<StoredWork>(
      'select * from record_assignment where project_id = $1 and deleted_at is null',
    ),
    ({ record_id }) => record_id,
  )
  const byId = new Map(records.map((r) => [r.id, r]))
  const byRecord = Map.groupBy(changes, ({ record_id }) => record_id)
  const gone = await ask<{ id: string; type: string; key: string; links: number }>(
    `select r.id, r.type, r.key, (select count(*)::int from record_link l
                                   where l.from_id = r.id and l.deleted_at is null) as links
       from record r where r.project_id = $1 and r.deleted_at is not null`,
  )
  const ofDeleted = gone.flatMap(({ id, type, key, links }) => {
    const { values, wrong } = playedBack(byRecord.get(id) ?? [])
    return [
      ...wrong,
      ...(values.get(DELETED) === 'true' ? [] : ['deleted, and its history does not say so']),
      ...(links === 0 ? [] : ['a link of a deleted record']),
    ].map((problem) => `${type} ${key} (deleted): ${problem}`)
  })
  const ofLive = records.flatMap((r) => {
    const own = byRecord.get(r.id) ?? []
    const { values, wrong } = playedBack(own)
    // whose work it is is no property of the record
    const written = own.filter(({ path }) => path !== '@assigned_party')
    const operations = new Set(written.map(({ operation_id }) => operation_id)).size
    const key = keyAgain(r, byId, parties, models)
    const partyField = models.types.get(r.type)?.partyField ?? null
    const party = partyField === null ? null : (r.data[partyField] ?? null)
    return [
      ...wrong,
      ...(same(values, storedValues(r, work.get(r.id) ?? [], models))
        ? []
        : ['its history does not tell what it is']),
      ...(key === r.key ? [] : [`its key should be ${key}`]),
      // an approval says of an empty field that it was
      ...(hasNull({ ...r.data, $ok: 0 }) ? ['null in data'] : []),
      ...(r.links.every((l) => byId.has(l.to_id)) ? [] : ['a link to a deleted record']),
      ...(party === r.party_id ? [] : ['its party column']),
      ...(r.version === operations
        ? []
        : [`version ${String(r.version)} after ${String(operations)}`]),
    ].map((problem) => `${r.type} ${r.key}: ${problem}`)
  })
  return [...ofDeleted, ...ofLive]
}
