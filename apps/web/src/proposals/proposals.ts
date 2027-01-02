import type {
  Proposal,
  ProposalField,
  ProposalGroup,
  ProposalPage,
} from '../api/proposals-schema.ts'
import type { TableView } from '../api/views-client.ts'
import { cellText, cellView, type CellContext } from '../grid/cell-value.ts'
import type { Locale } from '../messages.ts'
import { labelText } from '../ui/show.ts'

// Values that wait for a yes (decision 0034 §7), worked out from what the server says of them. Pure.

/** What the server calls the places it speaks of; the table on the page need not have a column for them. */
export type Names = Pick<ProposalPage, 'fields' | 'lists'>
export const NO_NAMES: Names = { fields: {}, lists: {} }
/** The very same where nothing is new. */
export function withNames(known: Names, { fields, lists }: Names): Names {
  const isNew = Object.keys(fields).some((path) => !Object.hasOwn(known.fields, path))
  if (!isNew) return known
  return { fields: { ...known.fields, ...fields }, lists: { ...known.lists, ...lists } }
}
export const fieldOf = ({ fields }: Names, path: string): ProposalField | null =>
  fields[path] ?? null

/** Whether the person can be told which field it is and what is asked for. */
export function isNamed({ path, value }: Pick<Proposal, 'path' | 'value'>, names: Names): boolean {
  const field = fieldOf(names, path)
  if (field === null || Object.keys(field.name).length === 0) return false
  if (field.type !== 'choice') return true
  const options = names.lists[field.list ?? ''] ?? []
  return [value].flat().every((one) => one === null || options.some(({ id }) => id === one))
}

/** What the project calls a record of the table; null: this person is not told. */
export const recordName = ({ create, form }: TableView, locale: Locale): string | null => {
  const label = create?.label ?? form?.recordLabel
  return label === undefined ? null : labelText(label, locale, '') || null
}

const NO_ROW = { id: '', version: 0, key: '', closed: [] }
/** As a table writes it; null: nothing. Of a place without a name a plain text or number is still told. */
export function valueText(
  value: unknown,
  path: string,
  names: Names,
  context: CellContext,
): string | null {
  const name = {}
  const { type = 'text', unit, list } = fieldOf(names, path) ?? {}
  const own = { ...context, lists: names.lists }
  // it has no row here, and no heading over it
  const plain = { path: 'value', label: name, name, type, unit, list }
  return cellText(cellView({ ...NO_ROW, values: { value } }, plain, own), own)
}

/** What the person can say yes to; a no can be said to the others as well. What cannot be named is not accepted. */
export const isAcceptable = (one: Proposal, names: Names): boolean =>
  one.canDecide && !one.isChanged && !one.isUnreadable && isNamed(one, names)

export const spotOf = ({ recordId, path }: Pick<Proposal, 'recordId' | 'path'>): string =>
  `${recordId} ${path}`

/** By the place: what can be accepted there, where that is more than one value. Of those the person chooses one. */
export function contested(
  proposals: readonly Proposal[],
  names: Names,
): ReadonlyMap<string, readonly Proposal[]> {
  const spots = new Map<string, readonly Proposal[]>()
  for (const one of new Map(proposals.map((each) => [each.id, each])).values())
    if (isAcceptable(one, names)) spots.set(spotOf(one), [...(spots.get(spotOf(one)) ?? []), one])
  return new Map([...spots].filter(([, all]) => all.length > 1))
}

/** What the box of a record, and that of the whole list, chooses. */
export const chosenByBox = (
  rows: readonly Proposal[],
  spots: ReadonlyMap<string, unknown>,
  names: Names,
): readonly Proposal[] => rows.filter((one) => isAcceptable(one, names) && !spots.has(spotOf(one)))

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
