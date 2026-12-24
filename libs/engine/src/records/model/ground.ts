/**
 * What a record stands on: the one the first part of its key links to (decision 0019 §2, "Bağlar birbiriyle uyuşur").
 * Asked by the writer, which refuses links that disagree, and by a list one chooses from, which leaves them out.
 */
import type { CompiledRecords, RecordModel } from './types.ts'

export interface Ground {
  readonly field: string
  readonly to: string
}

/** The first part of the key, when it is a link: what records of the type stand on. */
export function baseOf(model: RecordModel | undefined): Ground | null {
  const first = model?.key[0]
  const field = first === undefined ? undefined : model?.fields.get(first.field)
  return first !== undefined && field?.type === 'link' ? { field: first.field, to: field.to } : null
}

/** The fields with one link: a list says nothing about where the record stands. */
export const singleFields = (model: RecordModel): readonly Ground[] =>
  [...model.fields].flatMap(([field, def]) =>
    def.type === 'link' && !def.many ? [{ field, to: def.to }] : [],
  )

export interface Narrowed {
  /** What the records the field can link to stand on. */
  readonly base: Ground
  /** The other links of the same record that say on which one: where one is filled in, only its records fit. */
  readonly by: readonly string[]
}

/** Null: whatever the rest of the row says, every record fits the field. */
export function narrowedBy(
  { types }: CompiledRecords,
  model: RecordModel,
  name: string,
): Narrowed | null {
  const own = singleFields(model).find(({ field }) => field === name)
  const base = own === undefined ? null : baseOf(types.get(own.to))
  if (base === null) return null
  const by = singleFields(model).filter(({ field, to }) => field !== name && to === base.to)
  return by.length === 0 ? null : { base, by: by.map(({ field }) => field) }
}
