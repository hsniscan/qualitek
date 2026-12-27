// Whether a column can be taken away, and what keeps it, in the names of the project (decision 0031, "6b-2'nin
// tarifi", Adım 5 and 6). The engine says where the project uses the column; the page is told what is there.
import { jsonEqual, type JsonObject, type JsonValue } from '@qualitek/definition'
import {
  planArchiveColumn,
  type CompiledAccess,
  type OwnColumn,
  type RemovalPlace,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { createRecent } from '../access/recent.ts'
import { labelsAt, type Label } from '../roles/labels.ts'

/** One thing that keeps the column: names from the outside in, as a table and a part of its form. */
export interface KeptBy {
  readonly kind: RemovalPlace['kind']
  readonly labels: readonly Label[]
  readonly part?: NonNullable<RemovalPlace['part']>
}
export interface Removal {
  readonly isAllowed: boolean
  /** Empty when it is allowed; and when nobody could do anything about what is wrong. */
  readonly places: readonly KeptBy[]
}

/** The address as labelsAt walks it: a place in a list is a step, and what an archived field is called stands in it. */
const addressOf = (where: string): string =>
  where
    .replaceAll(/\[(\d+)\]/gu, '.$1')
    .replace(/^(record_types\.\w+\.archived_fields\.\w+)\b(?!\.field\b)/u, '$1.field')

/** A rule of the records that has no name (what is measured of them) is not called what the records are. */
function namesOf(definition: JsonObject, { kind, where }: RemovalPlace): readonly Label[] {
  const labels = labelsAt(definition, addressOf(where))
  const isOfType = kind === 'rule' && where.startsWith('record_types.')
  return isOfType && labels.length < 2 ? [] : labels
}

/** Each thing once, however often the column is in it. */
export function keptBy(definition: JsonObject, places: readonly RemovalPlace[]): readonly KeptBy[] {
  const all = places.map((place): KeptBy => ({
    ...{ kind: place.kind, labels: namesOf(definition, place) },
    ...(place.part === undefined ? {} : { part: place.part }),
  }))
  const isSame = (a: KeptBy, b: KeptBy): boolean =>
    jsonEqual(a as unknown as JsonValue, b as unknown as JsonValue)
  return all.filter((one, i) => all.findIndex((other) => isSame(one, other)) === i)
}

/** For the log: places of the definition. The heading of a column in a sheet is a name, and goes. */
export const loggedPlaces = (places: readonly RemovalPlace[]): readonly string[] =>
  places.slice(0, 20).map(({ where }) => where.replace(/\[['"].*$/u, ''))

export interface RemovalAsked extends OwnColumn {
  readonly projectId: string
  readonly versionId: string
  readonly recordType: string
  readonly definition: JsonObject
  readonly compiled: CompiledAccess
}

/** Columns of which it is remembered: a stored definition never changes, and to ask takes a fifth of a second. */
const REMEMBERED = 1000

export function createRemoval(logger: Logger): (asked: RemovalAsked) => Removal {
  const known = createRecent<Removal>(REMEMBERED)
  const ask = ({ definition, compiled, view, field, ...ids }: RemovalAsked): Removal => {
    const plan = planArchiveColumn(definition, { view, field }, compiled)
    if (plan.ok) return { isAllowed: true, places: [] }
    if (plan.code === 'column_not_removable')
      return { isAllowed: false, places: keptBy(definition, plan.places) }
    if (plan.code === 'column_rejected') {
      const { projectId, versionId } = ids
      const problems = plan.problems.slice(0, 20)
      logger.error('column rejected', { projectId, versionId, view, field, problems })
    }
    return { isAllowed: false, places: [] }
  }
  return (asked) => {
    const key = [asked.versionId, asked.recordType, asked.field].join(' ')
    const before = known.get(key)
    if (before !== undefined) return before
    const now = ask(asked)
    known.set(key, now)
    return now
  }
}
