/**
 * What tells two records apart where one of them is chosen (decision 0024 §3, `describe` of a record type), for one
 * person. Whoever sees the type only at the end of a link gets nothing but the number, and so does whoever sees none of
 * the fields: the answer is the one of a type that describes itself by nothing.
 */
import type { ViewColumn } from './view-definition.ts'
import type { Label } from './column-names.ts'
import { showsSteps } from './query.ts'
import { firstMissing, RUNS } from './readiness.ts'
import type { Runs } from './readiness.ts'
import type { Access } from './types.ts'
import type { ListOption } from './view-columns.ts'

export type DescribeColumn = Pick<ViewColumn, 'path' | 'type' | 'unit' | 'list'> & {
  readonly label: Label
}

export interface Described {
  readonly columns: readonly DescribeColumn[]
  /** The option lists the columns name. */
  readonly lists: Readonly<Record<string, readonly ListOption[]>>
}

/** Null: only the number is shown. */
export function describedBy(access: Access, type: string, runs: Runs = RUNS): Described | null {
  const described = access.compiled.described.get(type)
  const grant = access.record(type, 'read')
  if (described === undefined || grant === null) return null
  const columns = described.columns
    .filter(
      ({ steps, needs, neverGiven }) =>
        !neverGiven && firstMissing([needs], runs) === null && showsSteps(access, grant, steps),
    )
    .map(({ path, label, type: kind, unit, list }) => ({
      ...{ path, label, type: kind },
      ...(unit === undefined ? {} : { unit }),
      ...(list === undefined ? {} : { list }),
    }))
  if (columns.length === 0) return null
  const lists = new Set(columns.flatMap(({ list }) => list ?? []))
  return {
    columns,
    lists: Object.fromEntries([...lists].map((id) => [id, described.lists.get(id) ?? []])),
  }
}
