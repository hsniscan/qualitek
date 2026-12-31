/**
 * What a file may open beside its own records (decision 0034 §4; contract §9): the links of `open`, and for each where a
 * row says the parts of its number and its other fields. A link, a type or a source the person does not see is not told.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { entries, get, strings } from '@qualitek/definition/json'
import { singleFields } from '../records/model/ground.ts'
import type { CompiledRecords, RecordField, RecordModel } from '../records/model/types.ts'
import { pathRights, writerOf } from './cell-write.ts'
import { labelOf } from './column-names.ts'
import type { Label } from './column-names.ts'
import { isShown } from './query.ts'
import type { Access } from './types.ts'

/** A link of the rows whose records an upload may open, and what is known of a new one. `from`: a path of the row. */
export interface OpenedLink {
  /** Without a place: of a link with numbered places all of them. */
  readonly path: string
  /** The record type it points to, and what one of its records is called. */
  readonly type: string
  readonly label: Label
  /** Every field of its number, in its order; `from` null: the text of the cell itself. */
  readonly key: readonly { readonly field: string; readonly from: string | null }[]
  /** Its other links and whose it is (`isOwner`), where a row says them and the person may write them. */
  readonly values: readonly {
    readonly field: string
    readonly from: string
    readonly label: Label
    readonly isOwner?: true
  }[]
  /** Texts a new one needs and no row says. */
  readonly asks: readonly { readonly field: string; readonly label: Label }[]
}
export interface EntryOpens {
  /** The day of a row; null: no date describes its type. */
  readonly day: string | null
  /** In the order of the entry; never empty. */
  readonly links: readonly OpenedLink[]
}

/** Of one version, for nobody in particular. */
export interface CompiledOpens {
  /** The dates that describe a record of the type, in the order they are written. */
  readonly days: readonly string[]
  readonly links: readonly {
    readonly path: string
    readonly to: string
    readonly label: Label
    /** Of the type it points to, by the name of the field. */
    readonly names: ReadonlyMap<string, Label>
  }[]
}

export function compileOpens(
  definition: JsonObject,
  type: string,
  entry: JsonValue,
): CompiledOpens {
  const defOf = (id: string): JsonValue | undefined => get(get(definition, 'record_types'), id)
  const own = defOf(type)
  const fieldDef = (path: string): JsonValue | undefined => get(get(own, 'fields'), path)
  return {
    days: strings(get(own, 'describe')).filter((path) => get(fieldDef(path), 'type') === 'date'),
    links: strings(get(entry, 'open')).flatMap((path) => {
      const to = get(fieldDef(path), 'to')
      const target = typeof to === 'string' ? defOf(to) : undefined
      if (typeof to !== 'string' || target === undefined) return []
      const names = entries(get(target, 'fields')).map(([id, def]) => [id, labelOf(def)] as const)
      return [{ path, to, label: labelOf(target), names: new Map(names) }]
    }),
  }
}

const isText = (field: RecordField | undefined): boolean =>
  field?.type === 'text' || field?.type === 'long_text'

/** Undefined: the person is told of no link, and nothing is opened besides. */
export function opensOfEntry(
  access: Access,
  models: CompiledRecords,
  type: string,
  { days, links }: CompiledOpens,
): EntryOpens | undefined {
  const [read, row] = [access.record(type, 'read'), models.types.get(type)]
  if (read === null || row === undefined) return undefined
  const sees = (path: string): boolean => isShown(access, read, path)
  const told = links.flatMap((link): OpenedLink[] => {
    const model = models.types.get(link.to)
    if (model?.ready !== true || !sees(link.path) || access.record(link.to, 'read') === null)
      return []
    /** Where a row says a link or the owner of the new record; two that could are none. */
    const sourceOf = (field: string): string | null => {
      const def = model.fields.get(field)
      if (def?.type === 'party')
        return field === model.partyField && row.partyField !== null && sees(row.partyField)
          ? row.partyField
          : null
      if (def?.type !== 'link' || def.many) return null
      const [one, ...more] = singleFields(row).filter(
        (own) => own.to === def.to && own.field !== link.path && sees(own.field),
      )
      return more.length > 0 ? null : (one?.field ?? null)
    }
    const key = keyOf(model, sourceOf)
    if (key === null) return []
    const isInKey = (field: string): boolean => key.some((part) => part.field === field)
    const writer = writerOf(access, models, link.to)
    const mayGive = (field: string): boolean =>
      writer !== null && !isInKey(field) && pathRights(writer, field).create
    const named = (field: string): { field: string; label: Label } => ({
      ...{ field, label: link.names.get(field) ?? {} },
    })
    const given = [...model.fields.keys()].filter(mayGive)
    return [
      {
        ...{ path: link.path, type: link.to, label: link.label, key },
        values: given.flatMap((field) => {
          const from = sourceOf(field)
          if (from === null) return []
          return [
            { ...named(field), from, ...(field === model.partyField ? { isOwner: true } : {}) },
          ]
        }),
        asks: given.flatMap((field) => {
          const def = model.fields.get(field)
          return isText(def) && def?.required === true ? [named(field)] : []
        }),
      },
    ]
  })
  if (told.length === 0) return undefined
  return { day: days.find(sees) ?? null, links: told }
}

/** Null: a row cannot say the whole number, which is one text and the links it stands on. */
function keyOf(
  { key, fields }: RecordModel,
  sourceOf: (field: string) => string | null,
): OpenedLink['key'] | null {
  const parts = key.map(({ field }) => ({
    ...{ field, from: sourceOf(field), isText: isText(fields.get(field)) },
  }))
  const isWhole =
    parts.filter((part) => part.isText).length === 1 &&
    parts.every((part) => part.isText || part.from !== null)
  return isWhole ? parts.map(({ field, from }) => ({ field, from })) : null
}
