import type { Proposal, ProposalGroup } from '../api/proposals-schema.ts'
import type { TableColumn, TableView } from '../api/views-client.ts'
import { cellText, cellView, type CellContext } from '../grid/cell-value.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'

// Values that wait for a yes (decision 0034 §7), worked out from what the server says of them. Pure.

export const columnOf = (view: TableView, path: string): TableColumn | null =>
  [...view.columns, ...(view.others ?? []), ...(view.imports?.others ?? [])].find(
    (one) => one.path === path,
  ) ?? null

/** What the project calls a record of the table; null: this person is not told. */
export const recordName = ({ create, form }: TableView, locale: Locale): string | null => {
  const label = create?.label ?? form?.recordLabel
  return label === undefined ? null : labelText(label, locale, '') || null
}

const NO_ROW = { id: '', version: 0, key: '', closed: [] }
/** As the table writes it; null: nothing. Of a column the table has not a plain text or number is still told. */
export function valueText(
  value: unknown,
  column: TableColumn | null,
  context: CellContext,
): string | null {
  const name = {}
  const { type = 'text', unit, list } = column ?? {}
  // it has no row here, and no heading over it
  const plain = { path: 'value', label: name, name, type, unit, list }
  return cellText(cellView({ ...NO_ROW, values: { value } }, plain, context), context)
}

/** What the person can say yes to; a no can be said to the others as well. */
export const isAcceptable = ({ canDecide, isChanged, isUnreadable }: Proposal): boolean =>
  canDecide && !isChanged && !isUnreadable

export const spotOf = ({ recordId, path }: Pick<Proposal, 'recordId' | 'path'>): string =>
  `${recordId} ${path}`

/** By the place: what can be accepted there, where that is more than one value. Of those the person chooses one. */
export function contested(
  proposals: readonly Proposal[],
): ReadonlyMap<string, readonly Proposal[]> {
  const spots = new Map<string, readonly Proposal[]>()
  for (const one of new Map(proposals.map((each) => [each.id, each])).values())
    if (isAcceptable(one)) spots.set(spotOf(one), [...(spots.get(spotOf(one)) ?? []), one])
  return new Map([...spots].filter(([, all]) => all.length > 1))
}

/** What the box of a record, and that of the whole list, chooses. */
export const chosenByBox = (
  rows: readonly Proposal[],
  spots: ReadonlyMap<string, unknown>,
): readonly Proposal[] => rows.filter((one) => isAcceptable(one) && !spots.has(spotOf(one)))

/** Chosen or not any more; of one place no two stay chosen. */
export function withChoice(
  chosen: ReadonlySet<string>,
  one: Proposal,
  isChosen: boolean,
  spots: ReadonlyMap<string, readonly Proposal[]>,
): ReadonlySet<string> {
  const next = new Set(chosen)
  if (!isChosen) next.delete(one.id)
  else {
    for (const { id } of spots.get(spotOf(one)) ?? []) next.delete(id)
    next.add(one.id)
  }
  return next
}

/** The rows of each record together, in the order they came. */
export function byRecord(rows: readonly Proposal[]): readonly (readonly Proposal[])[] {
  const records = new Map<string, readonly Proposal[]>()
  for (const one of rows) records.set(one.recordId, [...(records.get(one.recordId) ?? []), one])
  return [...records.values()]
}

/** As much as the server takes at once. */
export const PART = { values: 2000, records: 400 } as const
/** The ids in parts; those of one record go together. */
export function partsOf(
  rows: readonly Proposal[],
  most: { readonly values: number; readonly records: number } = PART,
): readonly (readonly string[])[] {
  const parts: { ids: readonly string[]; records: number }[] = []
  for (const record of byRecord(rows)) {
    const ids = record.map(({ id }) => id)
    const last = parts.at(-1)
    if (last && last.records < most.records && last.ids.length + ids.length <= most.values) {
      last.ids = [...last.ids, ...ids]
      last.records += 1
    } else parts.push({ ids, records: 1 })
  }
  return parts.map(({ ids }) => ids)
}

/** What of the list is asked for; null: all. */
export interface WaitingFilter {
  /** The id of a company; `NOBODY`: those without one, or whose is not told. */
  readonly party: string | null
  readonly path: string | null
}
export const NOBODY = '-'
export const ALL: WaitingFilter = { party: null, path: null }
/** Without what no group has any more. */
export function usableFilter(
  groups: readonly ProposalGroup[],
  { party, path }: WaitingFilter,
): WaitingFilter {
  const ofParty = groupsWithin(groups, { party, path: null })
  if (ofParty.length === 0) return ALL
  return { party, path: groupsWithin(ofParty, { party, path }).length === 0 ? null : path }
}
export const groupsWithin = (
  groups: readonly ProposalGroup[],
  { party, path }: WaitingFilter,
): readonly ProposalGroup[] =>
  groups.filter(
    (one) =>
      (party === null || (one.party?.id ?? NOBODY) === party) &&
      (path === null || one.paths.includes(path)),
  )
