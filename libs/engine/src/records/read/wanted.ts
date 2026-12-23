/**
 * Which fields are to be read of a record, and of the records its links point to (decision 0019 §1): a tree made of the
 * paths of a view, or every field the person may see on some record of the type.
 */
import type { AccessStep } from '@qualitek/definition'
import type { RecordGrant } from '../../access/grant.ts'
import type { Access } from '../../access/types.ts'

/** Paths as a view writes them ('weight', 'left.heat', 'box.box_no'), or all there is. */
export type ReadFields = 'all' | readonly string[]

export interface WantedField {
  /** Of a group: the fields of each item; null: all of them. */
  readonly items: ReadonlyMap<string, ReadonlySet<string>> | null
  /** Of a link: the fields of the records it points to; null: only what names them. */
  readonly target: Wanted | null
}
/** By the name of the field or the group. */
export type Wanted = ReadonlyMap<string, WantedField>

const WHOLE: WantedField = { items: null, target: null }

function itemsOf(steps: readonly AccessStep[]): WantedField['items'] {
  const parts = steps.flatMap(({ item, path }) => {
    const [, part] = path.split('.')
    return item === null || part === undefined ? [] : [{ item, part }]
  })
  if (parts.length === 0) return null
  const byItem = Map.groupBy(parts, ({ item }) => item)
  return new Map([...byItem].map(([item, all]) => [item, new Set(all.map(({ part }) => part))]))
}

/** `paths`: each as the fields it reads one after the other. */
function treeOf(paths: readonly (readonly AccessStep[])[]): Wanted {
  const heads = Map.groupBy(
    paths.filter((steps) => steps.length > 0),
    ([first]) => first?.path.split('.')[0] ?? '',
  )
  return new Map(
    [...heads].map(([name, all]) => {
      const further = all.map(([, ...rest]) => rest).filter((rest) => rest.length > 0)
      const target = further.length === 0 ? null : treeOf(further)
      return [name, { items: itemsOf(all.flatMap(([first]) => first ?? [])), target }]
    }),
  )
}

export function wantedFields(
  { compiled }: Access,
  { type, permits }: RecordGrant,
  fields: ReadFields,
): Wanted {
  if (fields === 'all') {
    const names = [...(compiled.types.get(type)?.fields.keys() ?? [])]
    return new Map(
      names
        .filter((name) => permits.some(({ visible }) => visible.has(name)))
        .map((name) => [name, WHOLE]),
    )
  }
  const paths = fields.map((path) => {
    const steps = compiled.steps(type, path)
    // whoever takes paths from a request asks queryPath first and answers unknown_field
    if (steps === undefined || steps.length === 0)
      throw new RangeError(`read records: no field '${path}' in '${type}'`)
    return steps
  })
  return treeOf(paths)
}
