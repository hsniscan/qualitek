/**
 * What a request writes into one record, checked and in the form it is stored in (decision 0019 §2). Pure: the caller
 * gives the record as it is, read under its lock, and asks the database what only that knows (`asks`). The rights of
 * the person on this record come after it and are asked with `asked` (checkCreate, checkUpdate): nothing says that a
 * value is the one that stands there already, only `data` leaves it out.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { Changes } from '../../access/changes.ts'
import type { Ask } from './asks.ts'
import type { Clock } from './clock.ts'
import { changedKeys, dataAfter } from './data.ts'
import { errorAt } from './errors.ts'
import type { FieldError, Place } from './errors.ts'
import { evaluate } from './evaluate.ts'
import { LIMITS } from './limits.ts'
import { checkLinks, linksNothing } from './links.ts'
import type { CheckedLinks, LinkChange, LinkNow, LinksNow } from './links.ts'
import type { Missing } from './parts.ts'
import { recordReader } from './reader.ts'
import { namedFields, readSections } from './sections.ts'
import type { Json, Section } from './sections.ts'
import { addsNoRow, checkTable } from './tables.ts'
import type { CheckedTable, RowsNow, TableChange } from './tables.ts'
import type { LinkField, RecordField, RecordModel, TableField } from './types.ts'

/** A record as it stands: `data`, and what the person sees of its links and table rows, by field. */
export interface RecordNow {
  readonly data: JsonObject
  readonly links: Readonly<Record<string, LinksNow>>
  readonly rows: Readonly<Record<string, RowsNow>>
}

export interface WriteRequest {
  readonly model: RecordModel
  readonly id: string
  /** `values` of a new record, `changes` of one that is there; from outside. */
  readonly raw: unknown
  /** Null: the record is new. */
  readonly now: RecordNow | null
  /** Whether the person sees a field, by its path; one that is not seen is answered like one that is not there. */
  readonly sees: (path: string) => boolean
  /** What a condition calls today, in the zone of the project. */
  readonly clock: Clock
}

export interface WriteValues {
  /** What the request names, by path, for the rights: a default is not among them. */
  readonly asked: Changes
  /** The keys of `data` that change, a group as a whole; null: the key goes. */
  readonly data: Readonly<Record<string, JsonValue | null>>
  /** Of the values in `data`, those the engine wrote: defaults. */
  readonly filled: readonly Place[]
  readonly links: ReadonlyMap<string, LinkChange>
  readonly tables: ReadonlyMap<string, TableChange>
  readonly asks: readonly Ask[]
  /** Required files a new record does not have: a warning, not an error, until files can be sent (5-7). */
  readonly missingFiles: readonly string[]
  /** A new record without the party it must have: an error unless the rights fill one in (`withOwner`). */
  readonly ownerMissing: boolean
  /** Values the request carries, for the limit of a request with many records. */
  readonly count: number
}

export type CheckedWrite =
  | { readonly ok: true; readonly values: WriteValues }
  | { readonly ok: false; readonly errors: readonly FieldError[] }

interface Containers {
  readonly links: readonly (readonly [string, LinkField, CheckedLinks])[]
  readonly tables: readonly (readonly [string, TableField, CheckedTable])[]
}

type IsAsked = (field: RecordField | undefined, item?: string) => boolean
type Required = (missing: readonly Missing[]) => readonly FieldError[]

function readContainers(request: WriteRequest, raw: Json, required: Required): Containers {
  const { id: self, sees, now } = request
  return {
    links: namedFields(request, raw, 'link').map(([name, field, value]) => {
      const there = now === null ? null : (now.links[name] ?? new Map<string, LinkNow>())
      return [name, field, checkLinks({ field, self, sees, now: there, required }, value)] as const
    }),
    tables: namedFields(request, raw, 'table').map(([name, field, value]) => {
      const there = now === null ? null : (now.rows[name] ?? new Map<string, JsonObject>())
      return [name, field, checkTable({ field, sees, now: there, required }, value)] as const
    }),
  }
}

/**
 * Required links and tables that end up empty for sure. Of a record that is there only the only link of a field: what is
 * left of many links, hidden ones among them, is known to the writer.
 */
function emptyContainers(
  { model, now }: WriteRequest,
  raw: Json,
  { links, tables }: Containers,
): readonly (LinkField | TableField)[] {
  const isNew = now === null
  const left = [...model.fields].flatMap(([name, field]) =>
    isNew && (field.type === 'link' || field.type === 'table') && !Object.hasOwn(raw, name)
      ? [field]
      : [],
  )
  const emptied = [
    ...links.flatMap(([, field, { change }]) =>
      change !== null && (isNew || change.form === 'one') && linksNothing(change) ? [field] : [],
    ),
    ...tables.flatMap(([, field, { change }]) =>
      change !== null && isNew && addsNoRow(change) ? [field] : [],
    ),
  ]
  return [...left, ...emptied].filter((field) => field.required)
}

/** Paths of the cells a request writes. A row comes or goes as a whole: then the whole table must be open. */
function tablePaths(field: TableField, change: TableChange): readonly string[] {
  const rows = change.form === 'free' ? change.update : [...change.set.values()]
  const names = rows.flatMap(({ values }) => Object.keys(values))
  const whole = change.form === 'free' && change.add.length + change.remove.length > 0
  const paths = names.map((name) => field.columns.get(name)?.path ?? field.path)
  return whole ? [field.path, ...paths] : paths
}

/** Path in a role's list -> what is written there; one value stands for a path several items write. */
function askedOf(sections: readonly Section[], { links, tables }: Containers): Changes {
  const parts: readonly (readonly [string, unknown])[] = sections.flatMap(
    ({ fields, parts: { written } }) =>
      Object.entries(written).map(
        ([name, value]) => [fields.get(name)?.path ?? name, value] as const,
      ),
  )
  const linked = links.map(([name, , { change }]) => [name, change] as const)
  const cells = tables.flatMap(([, field, { change }]) =>
    change === null ? [] : tablePaths(field, change).map((path) => [path, change] as const),
  )
  return Object.fromEntries<unknown>([...parts, ...linked, ...cells])
}

const filledPlaces = ({ fields, item, parts }: Section): readonly Place[] =>
  Object.keys(parts.filled).map((name) => ({
    path: fields.get(name)?.path ?? name,
    ...(item === null ? {} : { item }),
  }))

const countOf = (value: unknown): number =>
  typeof value === 'object' && value !== null
    ? Object.values(value).reduce<number>((n, inner) => n + countOf(inner), 0)
    : 1

const changesOf = <T>(
  all: readonly (readonly [string, unknown, { readonly change: T | null }])[],
): ReadonlyMap<string, T> =>
  new Map(all.flatMap(([name, , { change }]) => (change === null ? [] : [[name, change] as const])))

interface Checked {
  readonly raw: Json
  readonly sections: readonly Section[]
  readonly containers: Containers
  readonly after: JsonObject
  readonly missing: readonly Missing[]
  readonly isAsked: IsAsked
}

function valuesOf({ model, now }: WriteRequest, checked: Checked): WriteValues {
  const { raw, sections, containers, after, missing, isAsked } = checked
  const files = missing.filter(
    ({ field, place }) => field.type === 'file' && isAsked(field, place.item),
  )
  const isOwner = ({ field, place }: Missing): boolean =>
    now === null && place.path === model.partyField && isAsked(field)
  const asks = [...containers.links, ...containers.tables].flatMap(([, , { asks: own }]) => own)
  return {
    asked: askedOf(sections, containers),
    data: changedKeys(now?.data ?? {}, after),
    filled: sections.flatMap(filledPlaces),
    links: changesOf(containers.links),
    tables: changesOf(containers.tables),
    asks: [...sections.flatMap(({ parts }) => parts.asks), ...asks],
    missingFiles: now === null ? files.map(({ place }) => place.path) : [],
    ownerMissing: missing.some(isOwner),
    count: countOf(raw),
  }
}

export function checkWrite(request: WriteRequest): CheckedWrite {
  const { model, now, raw, clock } = request
  if (!model.ready) throw new Error(`records: '${model.id}' cannot be written by this definition`)
  if (!isObject(raw)) return { ok: false, errors: [errorAt({ path: '' }, 'wrong_type')] }
  const { sections, errors: wrong } = readSections(request, raw)
  const after = dataAfter(now?.data ?? {}, sections)
  const reader = recordReader({ model, data: after, raw, isNew: now === null, wrong })
  // a required field is not asked for when that cannot be told
  const isAsked: IsAsked = (field, item) => {
    const when = field?.visibleWhen ?? null
    return when === null || evaluate(when, { read: reader(item ?? null), clock }) === true
  }
  const required: Required = (missing) =>
    missing.flatMap(({ place, field }) =>
      field.type !== 'file' && isAsked(field, place.item) ? [errorAt(place, 'required')] : [],
    )
  const containers = readContainers(request, raw, required)
  const missing = sections.flatMap(({ parts }) => parts.missing)
  const isOwner = ({ place }: Missing): boolean => now === null && place.path === model.partyField
  const empty = emptyContainers(request, raw, containers).filter((field) => isAsked(field))
  const errors = [
    ...wrong,
    ...[...containers.links, ...containers.tables].flatMap(([, , checked]) => checked.errors),
    ...required(missing.filter((one) => !isOwner(one))),
    ...empty.map(({ path }) => errorAt({ path }, 'required')),
  ]
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, LIMITS.errors) }
  const checked = { raw, sections, containers, after, missing, isAsked }
  return { ok: true, values: valuesOf(request, checked) }
}

/** The values of a new record with the party the rights gave it (`checkCreate().owner`), or what is still missing. */
export function withOwner(
  model: RecordModel,
  values: WriteValues,
  owner: string | null,
): CheckedWrite {
  const { partyField } = model
  const nothingToAdd =
    owner === null ? !values.ownerMissing : values.data[partyField ?? ''] === owner
  if (partyField === null || nothingToAdd) return { ok: true, values }
  if (owner === null) return { ok: false, errors: [errorAt({ path: partyField }, 'required')] }
  const data = { ...values.data, [partyField]: owner }
  const filled = [...values.filled, { path: partyField }]
  return { ok: true, values: { ...values, data, filled, ownerMissing: false } }
}
