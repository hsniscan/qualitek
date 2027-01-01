/**
 * The history of a write (decision 0019 §5): of every record what was done with it and a row for each thing that changed,
 * so that the record can be put together again from its history alone. What the engine did by itself says so: the
 * defaults, and the links that end and come back with a record.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import { OKS, oksOf } from '../model/approvals.ts'
import { standingPlace, textChange, TEXTS, textsOf } from '../model/texts.ts'
import type { RecordModel } from '../model/types.ts'
import { writeChange } from '../model/change-path.ts'
import type { ChangeColumns, ChangePlace } from '../model/change-path.ts'
import type { Assignment, AssignmentPlan } from './assign-records.ts'
import type { Cells, NewLink, NewTableRow } from './new-parts.ts'
import { ownValue } from './settled-row.ts'
import type { ErasedRow, NewRecord, RevivedRow, UpdatedRow } from './settled-row.ts'
import type { StandingLink } from './standing.ts'
import { sameValue } from '../model/values.ts'

export interface ChangeRow extends ChangeColumns {
  readonly recordId: string
  readonly type: string
  readonly oldValue: JsonValue | null
  readonly newValue: JsonValue | null
  readonly byEngine: boolean
}

interface Added {
  readonly place: ChangePlace
  /** What was there; without it nothing was. */
  readonly before?: JsonValue | null
  readonly value: JsonValue | null
  readonly byEngine: boolean
}

/** The texts that come, go or are others afterwards (decision 0034 §4a). */
function textsChanged(
  model: RecordModel,
  before: JsonObject,
  next: JsonValue | null,
): readonly Added[] {
  const [old, value] = [textsOf(before), textsOf(next === null ? {} : { [TEXTS]: next })]
  return [...new Set([...Object.keys(old), ...Object.keys(value)])].flatMap((key): Added[] => {
    const [was, is] = [ownValue(old, key), ownValue(value, key)]
    if (was === is) return []
    const place = standingPlace(model, key)
    // only a value that is written there takes a text away, so the field is there
    if (place === null) throw new Error('records: a text of no field')
    return [{ place: textChange(place), before: was, value: is, byEngine: false }]
  })
}

function valuesOf({ model, write, numbers }: NewRecord): readonly Added[] {
  const filled = new Set(write.filled.map(({ path, item }) => `${path} ${item ?? ''}`))
  const plain = Object.entries(write.data).flatMap(([field, value]): Added[] => {
    if (value === null) return []
    if (field === TEXTS) return [...textsChanged(model, {}, value)]
    if (model.fields.get(field)?.type !== 'group')
      return [{ place: { at: 'field', field }, value, byEngine: filled.has(`${field} `) }]
    return Object.entries(isObject(value) ? value : {}).flatMap(([groupItem, parts]) =>
      Object.entries(isObject(parts) ? parts : {}).map(([part, inner]) => ({
        place: { at: 'group' as const, field, groupItem, part },
        value: inner,
        byEngine: filled.has(`${field}.${part} ${groupItem}`),
      })),
    )
  })
  const numbered = Object.entries(numbers).map(([field, value]) => ({
    ...{ place: { at: 'field' as const, field }, value, byEngine: true },
  }))
  return [...plain, ...numbered]
}

const cellsOf = (
  { data, filled }: Cells,
  placeOf: (part: string) => ChangePlace,
): readonly Added[] =>
  Object.entries(data).map(([part, value]) => ({
    ...{ place: placeOf(part), value, byEngine: filled.has(part) },
  }))

const linkAdded = (link: NewLink): readonly Added[] => {
  const { id: linkId, field, to, position } = link
  return [
    { place: { at: 'link', field, linkId }, value: { id: to, position }, byEngine: false },
    ...cellsOf(link, (part) => ({ at: 'linkPart', field, linkId, part })),
  ]
}

const rowAdded = (row: NewTableRow): readonly Added[] => {
  const { id: rowId, field, position } = row
  return [
    { place: { at: 'row', field, rowId }, value: { id: rowId, position }, byEngine: false },
    ...cellsOf(row, (part) => ({ at: 'cell', field, rowId, part })),
  ]
}

const rowsOf = (
  { id: recordId, model: { id: type } }: Pick<NewRecord, 'id' | 'model'>,
  all: readonly Added[],
): readonly ChangeRow[] =>
  all.map(({ place, before = null, value, byEngine }) => ({
    ...writeChange(place),
    ...{ recordId, type, oldValue: before, newValue: value, byEngine },
  }))

export const changesOfNew = (
  record: NewRecord,
  links: readonly NewLink[],
  rows: readonly NewTableRow[],
): readonly ChangeRow[] =>
  rowsOf(record, [
    { place: { at: 'created' }, value: true, byEngine: false },
    ...valuesOf(record),
    ...links.flatMap(linkAdded),
    ...rows.flatMap(rowAdded),
  ])

type Values = Readonly<Record<string, JsonValue | null>>

/** Each value that is another one afterwards; both sides may lack a name. */
const differences = (
  before: Values,
  after: Values,
  placeOf: (name: string) => ChangePlace,
): readonly Added[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((name) => {
    const [old, value] = [ownValue(before, name), ownValue(after, name)]
    return sameValue(old ?? undefined, value ?? undefined)
      ? []
      : [{ place: placeOf(name), before: old, value, byEngine: false }]
  })

const inner = (value: JsonValue | null | undefined): JsonObject => (isObject(value) ? value : {})

function fieldsChanged({ model, now, write }: UpdatedRow): readonly Added[] {
  const filled = new Set(write.filled.map(({ path, item }) => `${path} ${item ?? ''}`))
  return Object.entries(write.data).flatMap(([field, value]): readonly Added[] => {
    if (field === TEXTS) return textsChanged(model, now.data, value)
    if (field === OKS)
      return differences(oksOf(now.data), oksOf({ [OKS]: value }), (key) => ({ at: 'ok', key }))
    const before = ownValue(now.data, field)
    if (model.fields.get(field)?.type !== 'group')
      return [{ place: { at: 'field', field }, before, value, byEngine: filled.has(`${field} `) }]
    const [old, next] = [inner(before), inner(value)]
    return [...new Set([...Object.keys(old), ...Object.keys(next)])].flatMap((groupItem) =>
      differences(inner(ownValue(old, groupItem)), inner(ownValue(next, groupItem)), (part) => ({
        ...{ at: 'group', field, groupItem, part },
      })).map((one) => ({
        ...one,
        byEngine: one.place.at === 'group' && filled.has(`${field}.${one.place.part} ${groupItem}`),
      })),
    )
  })
}

type Member = Readonly<Record<'id', string>> & { readonly position: number }

/** That a link stands, and where; the extra fields stay with the row of a link that ends. */
const memberOf = (id: string, position: number): JsonObject & Member => ({ id, position })

const linkGone = (link: StandingLink, byEngine: boolean): Added => ({
  place: { at: 'link', field: link.field, linkId: link.id },
  ...{ before: memberOf(link.target, link.position), value: null, byEngine },
})

const linkBack = ({ id, field, target, position }: StandingLink, byEngine: boolean): Added => ({
  place: { at: 'link', field, linkId: id },
  ...{ value: memberOf(target, position), byEngine },
})

function linksChanged({ links }: UpdatedRow): readonly Added[] {
  const { ended, edited, back, added, byEngine } = links
  const moved = edited.flatMap(({ link, position, through }): readonly Added[] => {
    const { id: linkId, field, target } = link
    const [before, value] = [memberOf(target, link.position), memberOf(target, position)]
    return [
      ...(link.position === position
        ? []
        : [{ place: { at: 'link' as const, field, linkId }, before, value, byEngine: false }]),
      ...differences(link.through, through, (part) => ({ at: 'linkPart', field, linkId, part })),
    ]
  })
  return [
    ...ended.map((link) => linkGone(link, byEngine.has(link.id))),
    ...moved,
    ...back.map((link) => linkBack(link, byEngine.has(link.id))),
    ...added.flatMap(linkAdded),
  ]
}

function rowsChanged({ rows: { ended, edited, back, added } }: UpdatedRow): readonly Added[] {
  return [
    ...ended.map(({ id: rowId, field, position }) => ({
      place: { at: 'row' as const, field, rowId },
      ...{ before: memberOf(rowId, position), value: null, byEngine: false },
    })),
    ...edited.flatMap(({ row: { id: rowId, field, data: before }, data }) =>
      differences(before, data, (part) => ({ at: 'cell', field, rowId, part })),
    ),
    ...back.map(({ id: rowId, field, position }) => ({
      place: { at: 'row' as const, field, rowId },
      ...{ value: memberOf(rowId, position), byEngine: false },
    })),
    ...added.flatMap(rowAdded),
  ]
}

export const changesOfUpdate = (row: UpdatedRow): readonly ChangeRow[] =>
  rowsOf(row, [...fieldsChanged(row), ...linksChanged(row), ...rowsChanged(row)])

export const changesOfDeleted = (row: ErasedRow): readonly ChangeRow[] =>
  rowsOf(row, [
    { place: { at: 'deleted' }, before: false, value: true, byEngine: false },
    ...(row.now.links ?? []).map((link) => linkGone(link, true)),
  ])

export const changesOfRevived = (row: RevivedRow): readonly ChangeRow[] =>
  rowsOf(row, [
    { place: { at: 'deleted' }, before: true, value: false, byEngine: false },
    ...row.links.map((link) => linkBack(link, true)),
  ])

/** Work that is given to a party, or taken back: of the record nothing changes, only whose work it is. */
export const changesOfAssigned = ({ ended, given }: AssignmentPlan): readonly ChangeRow[] => {
  const row = ({ id, recordId, type, partyId }: Assignment, isGiven: boolean): ChangeRow => ({
    ...writeChange({ at: 'assignment', assignmentId: id }),
    ...{ recordId, type, byEngine: false },
    ...(isGiven ? { oldValue: null, newValue: partyId } : { oldValue: partyId, newValue: null }),
  })
  return [...ended.map((one) => row(one, false)), ...given.map((one) => row(one, true))]
}
