import type { ColumnEffect, ColumnRight, OpenColumn } from '../api/views-client.ts'
import type { Label } from '../grid/types.ts'

// To which roles outside the house a new column is opened (decision 0031, "6b-3'ün tarifi"). Nobody has it before
// somebody chooses so on the summary, and only what the server has said can be given is given.

export type OutsideRole = NonNullable<ColumnEffect['outside']>[number]
/** With its name: it may not be told any more once it cannot be opened. */
export interface OpenedRole extends OpenColumn {
  readonly label: Label
}

/** What is sent. */
export const rightsIn = (open: readonly OpenedRole[]): readonly OpenColumn[] =>
  open.map(({ role, may }) => ({ role, may }))

const isGiveable = (outside: readonly OutsideRole[], { role, may }: OpenColumn): boolean =>
  outside.some((one) => one.role === role && one.may.includes(may))

/** `may` null: it does not see the column. The same choice is always written the same way, whatever came before it. */
export function openedTo(
  open: readonly OpenedRole[],
  outside: readonly OutsideRole[],
  role: string,
  may: ColumnRight | null,
): readonly OpenedRole[] {
  const label = outside.find((one) => one.role === role)?.label
  if (label === undefined) return open
  if (may !== null && !isGiveable(outside, { role, may })) return open
  const others = open.filter((one) => one.role !== role)
  if (may === null) return others
  return [...others, { role, label, may }].toSorted((a, b) => (a.role < b.role ? -1 : 1))
}

/** Of a summary that was read anew: what can still be given, and what goes. */
export function stillOpen(
  open: readonly OpenedRole[],
  outside: readonly OutsideRole[],
): { readonly open: readonly OpenedRole[]; readonly lost: readonly OpenedRole[] } {
  const [kept, lost] = [true, false].map((is) =>
    open.filter((one) => isGiveable(outside, one) === is),
  ) as [OpenedRole[], OpenedRole[]]
  return { open: kept, lost }
}
