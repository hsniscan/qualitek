/**
 * The second import of a file (decision 0034 §6, 228): the rows of a list are read again for records of another type,
 * each linked to the record of its own row. It is told by what the person may do with that other type, which the rights
 * to the first one do not say.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get, isString, strings } from '@qualitek/definition/json'
import type { CompiledRecords } from '../records/model/types.ts'
import { pathRights, writerOf } from './cell-write.ts'
import { labelOf } from './column-names.ts'
import type { Label } from './column-names.ts'
import type { RecordGrant } from './grant.ts'
import { importingAccess } from './import-rights.ts'
import { isShown, showsSteps } from './query.ts'
import type { Access } from './types.ts'
import type { TableColumn } from './view-compile.ts'

/** What is known of the second import: as of the first, without what a second one cannot have. */
export interface ThenEntry {
  readonly id: string
  readonly label: Label
  readonly mode: 'upsert'
  readonly match: readonly string[]
  /** Heading of a file -> path; only of what the person sees. */
  readonly columns: Readonly<Record<string, string>>
  readonly submits: false
  readonly isNumbered: boolean
}

/** Of one version, for nobody in particular. */
export interface CompiledThen {
  readonly entry: ThenEntry
  readonly type: string
  /** What one of its records is called. */
  readonly label: Label
  /** What is written into it is the record of the row; no heading fills it in. */
  readonly link: TableColumn
  /** Every field the entry names, each once. */
  readonly columns: readonly TableColumn[]
}

/** `grant`: to read the records of the second type. */
export type OfferedThen =
  | { readonly label: Label; readonly isClosed: true }
  | (CompiledThen & {
      readonly rights: { readonly canCreate: boolean; readonly canUpdate: boolean }
      readonly grant: RecordGrant<'read'>
    })

/** The columns of these paths of the type, without those that are not there. */
export type Resolve = (paths: readonly string[], type: string) => readonly TableColumn[]

export const headingsOf = (def: JsonValue): readonly (readonly [string, string])[] =>
  entries(get(def, 'columns')).flatMap(([heading, path]) =>
    isString(path) ? [[heading, path] as const] : [],
  )

/** `def`: the first entry. Undefined: it has no second one, or a definition from before says one that is not there. */
export function compileThen(
  definition: JsonObject,
  def: JsonValue,
  resolve: Resolve,
): CompiledThen | undefined {
  const [id, path] = [get(get(def, 'then'), 'import'), get(get(def, 'then'), 'link')]
  const second = isString(id) ? get(get(definition, 'imports'), id) : undefined
  const type = get(second, 'record_type')
  if (!isString(id) || !isString(path) || second === undefined || !isString(type)) return undefined
  const [link] = resolve([path], type)
  const first = get(def, 'record_type')
  const to = get(get(get(get(get(definition, 'record_types'), type), 'fields'), path), 'to')
  if (link === undefined || to !== first || get(second, 'mode') !== 'upsert') return undefined
  const [headings, match] = [headingsOf(second), strings(get(second, 'match'))]
  const columns = resolve([...new Set([...match, ...headings.map(([, one]) => one)])], type)
  return {
    entry: {
      ...{ id, label: labelOf(second), mode: 'upsert', match, submits: false },
      columns: Object.fromEntries(headings),
      isNumbered: columns.some((one) => one.type === 'sequence' && match.includes(one.path)),
    },
    ...{ type, label: labelOf(get(get(definition, 'record_types'), type)), link, columns },
  }
}

/**
 * Undefined: nothing is said of it. So where the person does not see the link, or the number a record is found by: they
 * would be told of a field that is closed. So too where they do not see whose the first record is: nobody would say
 * that a row names the number of another company, and its second record would go to the wrong one (227). Who sees it and
 * does not write it is told that it is closed, for the same reason.
 */
export function offeredThen(
  { access, models }: { readonly access: Access; readonly models: CompiledRecords },
  first: string,
  then: CompiledThen,
): OfferedThen | undefined {
  const [grant, read] = [access.record(then.type, 'read'), access.record(first, 'read')]
  const owner = models.types.get(first)?.partyField ?? null
  const isReady = models.types.get(then.type)?.ready === true
  if (grant === null || read === null || !isReady) return undefined
  if (owner !== null && !isShown(access, read, owner)) return undefined
  const sees = ({ steps, neverGiven }: TableColumn): boolean =>
    !neverGiven && showsSteps(access, grant, steps)
  const columns = then.columns.filter(sees)
  const seen = new Set(columns.map(({ path }) => path))
  if (!sees(then.link) || !then.entry.match.every((path) => seen.has(path))) return undefined

  const writer = writerOf(importingAccess(access, then.type), models, then.type)
  const may = (path: string): { readonly create: boolean; readonly update: boolean } =>
    writer === null ? { create: false, update: false } : pathRights(writer, path)
  // a number the program gives is written by the upload alone
  const number = columns.filter((one) => then.entry.match.includes(one.path))
  const typed = number.filter((one) => one.type !== 'sequence')
  const rights = {
    canCreate: [then.link, ...typed].every(({ path }) => may(path).create),
    canUpdate: may(then.link.path).update,
  }
  // Who does not say whose a new first record is, is not asked for it, and no row would be compared by it.
  const loader = writerOf(importingAccess(access, first), models, first)
  const saysOwner = owner === null || (loader !== null && pathRights(loader, owner).create)
  if (!saysOwner || (!rights.canCreate && !rights.canUpdate))
    return { label: then.label, isClosed: true }
  const headings = Object.entries(then.entry.columns).filter(([, path]) => seen.has(path))
  const entry = { ...then.entry, columns: Object.fromEntries(headings) }
  return { ...then, ...{ entry, columns, rights, grant } }
}
