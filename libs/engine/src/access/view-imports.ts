/**
 * The entries a file is uploaded into a table with (decision 0034 §1, §6): read once per version, then told to one person
 * as far as they see what the entry names. A path the definition does not have any more is as one that is closed.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get, isString, strings } from '@qualitek/definition/json'
import { labelOf } from './column-names.ts'
import type { Label } from './column-names.ts'
import { importingAccess } from './import-rights.ts'
import type { Access } from './types.ts'
import type { TableColumn } from './view-compile.ts'
import { compileOpens, opensOfEntry } from './view-opens.ts'
import type { CompiledOpens, EntryOpens } from './view-opens.ts'
import { compileThen, headingsOf, offeredThen } from './view-then.ts'
import type { CompiledThen, OfferedThen, Resolve } from './view-then.ts'
import type { CompiledRecords } from '../records/model/types.ts'

const MODES = ['insert', 'update', 'upsert'] as const

export interface ImportEntry {
  readonly id: string
  readonly label: Label
  readonly mode: (typeof MODES)[number]
  /** The fields a row finds its record by; whoever does not see all of them is not told of the entry. */
  readonly match: readonly string[]
  /** Heading of a file -> path; only of what the person sees. */
  readonly columns: Readonly<Record<string, string>>
  /** It sends the records to a step afterwards. */
  readonly submits: boolean
  /**
   * The program gives a part of `match`: a file brings that number with each row, and one that differs is ticked by
   * nobody but the person (decision 0034 §3, 230), for the program may have given it to another record.
   */
  readonly isNumbered: boolean
  /** What the file may open besides; left out: nothing. */
  readonly open?: EntryOpens
  /**
   * It adds records whose number stands on others, and its definition does not say at all whether it opens those: it is
   * from before that could be said. So it is for everybody, and no matter of rights; an empty `open` says that it opens
   * nothing.
   */
  readonly isFromBefore?: true
  /** A link of the number -> the one whose number is written for it where a file has none; left out: there is none. */
  readonly standIn?: Readonly<Record<string, string>>
}
type CompiledEntry = Omit<ImportEntry, 'open'> & { readonly opens: CompiledOpens }

/** Of one version, for nobody in particular. */
export interface CompiledImports {
  readonly entries: readonly CompiledEntry[]
  /** Every field the entries name, each once; those of the table too. */
  readonly columns: readonly TableColumn[]
  /** For each entry the import that reads the same rows again. */
  readonly thens: readonly (CompiledThen | undefined)[]
}

export function compileImports(
  definition: JsonObject,
  type: string,
  view: JsonValue,
  resolve: Resolve,
): CompiledImports {
  const named = strings(get(view, 'imports')).flatMap((id) => {
    const def = get(get(definition, 'imports'), id)
    const mode = MODES.find((one) => one === get(def, 'mode'))
    // a path of another type would name another field
    if (def === undefined || mode === undefined || get(def, 'record_type') !== type) return []
    const headings = headingsOf(def)
    const standIn = entries(get(def, 'stand_in')).flatMap(([holder, by]) =>
      isString(by) ? [[holder, by] as const] : [],
    )
    return [{ id, def, mode, headings, standIn, match: strings(get(def, 'match')) }]
  })
  const paths = named.flatMap(({ match, headings, standIn }) => [
    ...[...match, ...headings.map(([, p]) => p)],
    ...standIn.flat(),
  ])
  const columns = resolve([...new Set(paths)], type)
  const counted = new Set(columns.filter((one) => one.type === 'sequence').map(({ path }) => path))
  const links = new Set(columns.filter((one) => one.type === 'link').map(({ path }) => path))
  return {
    entries: named.map(({ id, def, mode, headings, standIn, match }) => ({
      ...{ id, label: labelOf(def), mode, match, columns: Object.fromEntries(headings) },
      submits: get(def, 'submit_step') !== undefined,
      isNumbered: match.some((path) => counted.has(path)),
      opens: compileOpens(definition, type, def),
      ...(mode !== 'update' && get(def, 'open') === undefined && match.some((p) => links.has(p))
        ? { isFromBefore: true as const }
        : {}),
      ...(standIn.length === 0 ? {} : { standIn: Object.fromEntries(standIn) }),
    })),
    columns,
    thens: named.map(({ def }) => compileThen(definition, def, resolve)),
  }
}

export interface OfferedImports {
  readonly entries: readonly ImportEntry[]
  /** By the id of the entry whose rows are read again; only of those the person is told of. */
  readonly seconds: ReadonlyMap<string, OfferedThen>
  /** By importingAccess: `import` together with this one in one permit. */
  readonly rights: { readonly canCreate: boolean; readonly canUpdate: boolean }
  /** What the entries that are offered name and the person sees. */
  readonly columns: readonly TableColumn[]
}

/** All of it or nothing: the comparison takes it only as the definition has it. */
const standInFor = (
  standIn: ImportEntry['standIn'],
  seen: ReadonlyMap<string, unknown>,
): Pick<ImportEntry, 'standIn'> =>
  standIn !== undefined &&
  Object.entries(standIn)
    .flat()
    .every((path) => seen.has(path))
    ? { standIn }
    : {}

/** `isShown`: of this person. Null: they upload nothing here, or there is no entry they are told of. */
export function offeredImports(
  { access, models }: { readonly access: Access; readonly models: CompiledRecords },
  type: string,
  { entries: all, columns, thens }: CompiledImports,
  isShown: (column: TableColumn) => boolean,
): OfferedImports | null {
  if (all.length === 0 || access.record(type, 'import') === null) return null
  const own = importingAccess(access, type)
  const seen = new Map(columns.filter(isShown).map((column) => [column.path, column]))
  const told = all
    .filter(({ match }) => match.every((path) => seen.has(path)))
    .map(({ opens, standIn, ...entry }): ImportEntry => {
      const open = opensOfEntry(own, models, type, opens)
      return {
        ...entry,
        ...standInFor(standIn, seen),
        columns: Object.fromEntries(Object.entries(entry.columns).filter(([, p]) => seen.has(p))),
        ...(open === undefined ? {} : { open }),
      }
    })
  if (told.length === 0) return null
  const ids = new Set(told.map(({ id }) => id))
  const seconds = all.flatMap(({ id }, i) => {
    const then = thens[i]
    const second = then && ids.has(id) ? offeredThen({ access, models }, type, then) : undefined
    return second === undefined ? [] : [[id, second] as const]
  })
  // in the order of these entries: that of all would tell of one that is left out
  const used = new Set(told.flatMap((entry) => [...entry.match, ...Object.values(entry.columns)]))
  return {
    entries: told,
    seconds: new Map(seconds),
    rights: {
      canCreate: own.record(type, 'create') !== null,
      canUpdate: own.record(type, 'update') !== null,
    },
    columns: [...used].flatMap((path) => seen.get(path) ?? []),
  }
}
