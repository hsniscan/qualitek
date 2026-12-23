/**
 * The projection of a response (decision 0014 §5, §9): from a record row to what the person may see of it. It copies
 * what is allowed instead of deleting what is not, so a value the definition does not know never leaves either.
 */
import type { Grant, GrantAction, RecordGrant, SeeAction } from './grant.ts'
import { RowMarks } from './row-marks.ts'
import { rowViews } from './row-view.ts'
import type { RowView } from './row-view.ts'
import { Told } from './told.ts'
import type { Access, CompiledField } from './types.ts'

export type RowValues = Readonly<Record<string, unknown>>

/**
 * A record as the row filter returns it. `values` holds data, derived values, state and engine fields under their
 * field ids. A field group is `{ item: { field: value } }`, a table a list of TableRow, and a link, or a rollup whose
 * value is a link, always a list of LinkedRow, also when it holds one record. A person or a party is a Told: an id
 * that stands in the place of one is not given.
 */
export interface RecordRow {
  readonly id: string
  readonly version: number
  readonly key: string
  readonly values: RowValues
}

/** The target of a link, marked by the row filter for `access.reference(type, action)`, the action of the record. */
export interface LinkedRow<A extends SeeAction = SeeAction> {
  readonly id: string
  readonly key: string
  /** Null: no grant covers the type, or the record is not there any more. */
  readonly marks: RowMarks<`reference_${A}`> | null
  /** The id of the row of the link. */
  readonly link?: string
  /** The number of its place, of a link that has them. */
  readonly slot?: number
  /** The target was deleted. */
  readonly deleted?: boolean
  readonly through?: RowValues
  /** Fields of the target the answer needs, for a path such as 'iso.revision'. */
  readonly values?: RowValues
}

/** A row of a table by its key: made by the server, or the option the row belongs to. */
export interface TableRow {
  readonly row: string
  readonly values: RowValues
}

export interface LinkedRecord {
  /** Taking a link away names the link: two of them may point to the same record. */
  readonly link?: string
  readonly slot?: number
  readonly id: string
  readonly key: string
  readonly through?: RowValues
  readonly values?: RowValues
}

/** The targets the person sees; of the others only that there are some. */
export interface LinkCell {
  readonly items: readonly LinkedRecord[]
  readonly hasHidden: boolean
  /**
   * Some are deleted. Told only to whoever sees every record of the type; anybody else is told that there is one they
   * do not see, since what happened to it is not theirs to know.
   */
  readonly hasDeleted?: true
  /** Only of a link with places: those that are taken by what is not shown. Without them they would look empty. */
  readonly hiddenSlots?: readonly number[]
}

export interface ProjectedRecord {
  readonly id: string
  readonly version: number
  readonly key: string
  readonly values: RowValues
  /** Fields left out on this row only, because records of others are in them too; the screen says why. */
  readonly closed: readonly string[]
}

/** Null when no permit covers the row: for this person the record does not exist. */
export type Projector<A extends SeeAction = SeeAction> = (
  row: RecordRow,
  marks: RowMarks<A>,
) => ProjectedRecord | null

type Fields = ReadonlyMap<string, CompiledField>
/** Undefined: the value is not given. */
type Copy = (value: unknown) => unknown
type CopyValues = (values: unknown) => Record<string, unknown> | undefined
/** The projection of the linked records of a type. */
interface Target {
  readonly show: (row: LinkedRow) => LinkedRecord | null
  /** Whether the person sees every record of the type there is. */
  readonly seesAll: boolean
}
type TargetOf = (type: string) => Target | null

const NO_FIELDS: Fields = new Map()
/** The id of a record is given beside its values, always. */
const ID = 'id'

const isRecord = (v: unknown): v is RowValues =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isLinkedRow = (v: unknown): v is LinkedRow =>
  isRecord(v) &&
  typeof v['id'] === 'string' &&
  typeof v['key'] === 'string' &&
  v['marks'] instanceof RowMarks

const isTableRow = (v: unknown): v is TableRow => isRecord(v) && typeof v['row'] === 'string'

/** The view of a record by its marks, which must be its own. */
function viewById<A extends GrantAction>(
  grant: Grant<A>,
): (id: string, marks: RowMarks<A>) => RowView | null {
  const viewOf = rowViews(grant)
  return (id, marks) => {
    if (marks.id !== id)
      throw new Error(`access: a row of '${grant.type}' with the marks of another row`)
    return viewOf(marks)
  }
}

/** Copies the fields the view shows. */
function copyFields(fields: Fields, view: RowView, targetOf: TargetOf): CopyValues {
  const plan = [...fields]
    // a value nobody knows the source of may be the id of a person: it is not given (decision 0019 §7)
    .filter(([, field]) => view.shows(field.path) && field.holds !== 'unresolved')
    .map(([name, field]) => [name, copyOf(field, view, targetOf)] as const)
  return (values) => {
    if (!isRecord(values)) return undefined
    const out: Record<string, unknown> = {}
    for (const [name, copy] of plan) {
      if (!Object.hasOwn(values, name)) continue
      const value = copy === null ? values[name] : copy(values[name])
      if (value !== undefined) out[name] = value
    }
    return out
  }
}

/** Who the values are, one or several; what is no Told is an id nobody has translated and is given as nothing. */
const openTold: Copy = (value) =>
  Array.isArray(value)
    ? value.flatMap((one) => Told.valueOf(one) ?? [])
    : (Told.valueOf(value) ?? null)

/** Null: the value is given as it is. */
function copyOf(field: CompiledField, view: RowView, targetOf: TargetOf): Copy | null {
  if (field.kind === 'value') return field.holds === undefined ? null : openTold
  const inner = copyFields(field.inner, view, targetOf)
  if (field.kind === 'link') return copyLink(field, inner, targetOf)
  const copy = field.kind === 'group' ? copyGroup(field, inner) : copyTable(inner)
  return (value) => (value === null ? null : copy(value))
}

function copyGroup(field: CompiledField, inner: CopyValues): Copy {
  return (value) => {
    if (!isRecord(value)) return undefined
    const out: Record<string, unknown> = {}
    for (const item of field.items) {
      const copied = Object.hasOwn(value, item) ? inner(value[item]) : undefined
      if (copied !== undefined) out[item] = copied
    }
    return out
  }
}

function copyTable(inner: CopyValues): Copy {
  const copyRow = (value: unknown): readonly TableRow[] => {
    const values = isTableRow(value) ? inner(value.values) : undefined
    return values === undefined ? [] : [{ row: (value as TableRow).row, values }]
  }
  return (value) => (Array.isArray(value) ? value.flatMap(copyRow) : undefined)
}

function copyLink(field: CompiledField, inner: CopyValues, targetOf: TargetOf): Copy {
  const target = field.to === undefined ? null : targetOf(field.to)
  const seen = (row: unknown): LinkedRecord | null => {
    // what is not a marked row could name a record the person does not see
    if (target === null || !isLinkedRow(row)) return null
    const record = target.show(row)
    const through = record === null ? undefined : inner(row.through)
    return record === null || through === undefined ? record : { ...record, through }
  }
  const isGone = (row: unknown): boolean =>
    target?.seesAll === true && isRecord(row) && row['deleted'] === true
  return (value): LinkCell | null => {
    // nobody works it out yet: that is not the same as a link to nothing
    if (value === null && field.engineWritten) return null
    const rows: readonly unknown[] = value === null ? [] : Array.isArray(value) ? value : [value]
    const shown = rows.map((row) => ({ row, record: seen(row) }))
    const rest = shown.filter(({ record }) => record === null).map(({ row }) => row)
    const gone = rest.filter(isGone).length
    return {
      items: shown.flatMap(({ record }) => record ?? []),
      hasHidden: gone < rest.length,
      ...(gone > 0 ? { hasDeleted: true } : {}),
      ...(field.slots ? { hiddenSlots: rest.flatMap(slotOf) } : {}),
    }
  }
}

const slotOf = (row: unknown): number[] =>
  isRecord(row) && typeof row['slot'] === 'number' ? [row['slot']] : []

/** One copier per view, made when a row needs it. */
function copiers(fields: Fields, targetOf: TargetOf): (view: RowView) => CopyValues {
  const made = new Map<RowView, CopyValues>()
  return (view) => {
    const copy = made.get(view) ?? copyFields(fields, view, targetOf)
    made.set(view, copy)
    return copy
  }
}

/** The fields of a record; a part of one of them may be named like the id and is an ordinary value. */
function fieldsOf(access: Access, type: string): Fields {
  const fields = access.compiled.types.get(type)?.fields ?? NO_FIELDS
  return new Map([...fields].filter(([name]) => name !== ID))
}

/** The projection of linked records, per record type, made when a link needs it. */
function linkTargets(access: Access, action: SeeAction): TargetOf {
  const make = (type: string): ReturnType<TargetOf> => {
    const grant = access.reference(type, action)
    if (grant === null) return null
    const viewOf = viewById(grant)
    const copierOf = copiers(fieldsOf(access, type), targetOf)
    const show: Target['show'] = ({ id, key, marks, link, slot, values }) => {
      const view = marks === null ? null : viewOf(id, marks)
      if (view === null) return null
      const copied = values === undefined ? undefined : copierOf(view)(values)
      return {
        ...(link === undefined ? {} : { link }),
        ...(slot === undefined ? {} : { slot }),
        ...{ id, key },
        ...(copied === undefined ? {} : { values: copied }),
      }
    }
    return { show, seesAll: grant.permits.some(({ reach }) => reach === 'all') }
  }
  const made = new Map<string, ReturnType<TargetOf>>()
  const targetOf: TargetOf = (type) => {
    if (!made.has(type)) made.set(type, make(type))
    return made.get(type) ?? null
  }
  return targetOf
}

/**
 * The projection of the records a grant of this person shows. What is exported passes the grant of the export: another
 * role may read more (§2).
 */
export function createProjector<A extends SeeAction>(
  access: Access,
  grant: RecordGrant<A>,
): Projector<A> {
  const viewOf = viewById(grant)
  const copierOf = copiers(fieldsOf(access, grant.type), linkTargets(access, grant.action))
  return ({ id, version, key, values }, marks) => {
    const view = viewOf(id, marks)
    if (view === null) return null
    return { id, version, key, values: copierOf(view)(values) ?? {}, closed: view.closed }
  }
}
