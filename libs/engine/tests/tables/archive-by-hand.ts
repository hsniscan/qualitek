/**
 * What is to become of the lists and the roles when a column goes and comes back (decision 0031 §9), worked out from the
 * definition as it is written and from what is remembered of the day it went. Nothing here asks the engine or reads the
 * archive: when the rule changes, this changes with it by hand.
 */
import type { JsonObject } from '@qualitek/definition'

type Lists = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>
export interface Role {
  readonly party_kind?: string
  readonly party_scope: string
  readonly modules: readonly string[]
  readonly records: Readonly<Record<string, readonly string[]>>
  readonly hidden_fields?: Lists[string]
  readonly readonly_fields?: Lists[string]
  readonly visible_fields?: Lists[string]
}
export const rolesOf = (definition: JsonObject): Readonly<Record<string, Role>> =>
  definition['roles'] as never

const TYPE = 'joint'
const MODULE = 'jobs'
/** What 'volume' is worked out from. */
export const SOURCES: Readonly<Record<string, string>> = { volume: 'size' }

/** The three lists of a role; null: it has no such list. */
export interface Three {
  readonly hidden: readonly string[] | null
  readonly readonly: readonly string[] | null
  readonly shown: readonly string[] | null
}
export const listsOf = (role: Role): Three => ({
  hidden: role.hidden_fields?.[TYPE] ?? null,
  readonly: role.readonly_fields?.[TYPE] ?? null,
  shown: role.visible_fields?.[TYPE] ?? null,
})

/** Whether somebody with the role finds the field in a joint, as far as its lists say. */
export const finds = (role: Role, { hidden, shown }: Three, field: string): boolean =>
  role.modules.includes(MODULE) &&
  (role.records[TYPE] ?? []).includes('read') &&
  !(hidden ?? []).includes(field) &&
  (shown === null || shown.includes(field))

/** What is remembered of a role on the day a column goes. */
export interface Day {
  readonly found: boolean
  readonly had: Three
}
export const dayOf = (definition: JsonObject, field: string): Readonly<Record<string, Day>> =>
  Object.fromEntries(
    Object.entries(rolesOf(definition)).map(([id, role]) => {
      const had = listsOf(role)
      return [id, { found: finds(role, had, field), had }]
    }),
  )

export const isOfTheHouse = ({ party_kind: kind, party_scope: scope }: Role): boolean =>
  kind === 'main_contractor' && scope === 'all'

const and = (list: readonly string[] | null, field: string): readonly string[] => [
  ...(list ?? []),
  field,
]

/** The lists of a role once the column is back. `day`: undefined of a role that was not there. */
export function afterReturn(
  role: Role,
  day: Day | undefined,
  field: string,
  isAdded: boolean,
): Three {
  const now = listsOf(role)
  const source = SOURCES[field]
  // a field worked out from a hidden one is hidden, so no list can name it as shown
  const cannotShow =
    source !== undefined &&
    ((now.hidden ?? []).includes(source) || (now.shown !== null && !now.shown.includes(source)))
  const wasNamed = (list: keyof Three): boolean => day?.had[list]?.includes(field) === true

  let { hidden, readonly, shown } = now
  if (wasNamed('hidden')) hidden = and(hidden, field)
  if (wasNamed('readonly')) readonly = and(readonly, field)
  // hidden by name as well, it says nothing there and may stand
  if (wasNamed('shown') && shown !== null && (!cannotShow || wasNamed('hidden')))
    shown = and(shown, field)
  const isHidden = (hidden ?? []).includes(field)
  if (!isOfTheHouse(role)) {
    const wouldFind = finds(role, { hidden, readonly, shown }, field)
    const isNew = wouldFind && day?.found !== true
    if (isNew || (isAdded && day === undefined && !isHidden)) hidden = and(hidden, field)
  } else if (shown !== null && (day === undefined || day.had.shown === null)) {
    if (!isHidden && !cannotShow) shown = and(shown, field)
  }
  return { hidden, readonly, shown }
}

/** The lists of a role without a column: they stay when nothing is left in them. */
export const afterGoing = (role: Role, field: string): Three => {
  const now = listsOf(role)
  const less = (list: readonly string[] | null): readonly string[] | null =>
    list?.filter((one) => one !== field) ?? null
  return { hidden: less(now.hidden), readonly: less(now.readonly), shown: less(now.shown) }
}

// ----------------------------------------------------------------------------- the lists
/** A list from which nothing is taken: what is away keeps its place in it. */
export type Whole = readonly string[]

/** An added one stands to the right of what it was put beside, and of all that is away there. */
export function whereAdded(whole: Whole, beside: string, away: ReadonlySet<string>): number {
  let at = whole.indexOf(beside) + 1
  while (at < whole.length && away.has(whole[at] ?? '')) at += 1
  return at
}
