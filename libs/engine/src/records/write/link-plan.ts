/**
 * What becomes of the links of a record when a request changes them (decision 0019 §2, "Bağ", "Sıralı yer"): which end,
 * which are new, which move or get other extra fields. Worked out in memory from every link that stands, those the
 * person does not see too: they stay where they are and their numbers are not given to another one.
 */
import { randomUUID } from 'node:crypto'
import type { JsonObject, JsonValue } from '@qualitek/definition'
import type { LinkChange, LinkEntry } from '../model/links.ts'
import { sameValue } from '../model/values.ts'
import { cellsOf } from './new-parts.ts'
import type { NewLink } from './new-parts.ts'
import type { StandingLink } from './standing.ts'

/** A link that stays, as it will be. */
export interface LinkEdit {
  readonly link: StandingLink
  readonly position: number
  readonly through: JsonObject
}

interface LinkAfter {
  readonly field: string
  readonly target: string
  readonly position: number
}

export interface FieldPlan {
  readonly ended: readonly StandingLink[]
  readonly added: readonly NewLink[]
  readonly edited: readonly LinkEdit[]
  /** Links that ended and stand again: only undoing brings one back (records/undo). */
  readonly back: readonly StandingLink[]
  readonly after: readonly LinkAfter[]
  /** Of each entry of the request by its place in the list: the link it turned out to be; null: it is new. */
  readonly stands: readonly (StandingLink | null)[]
}

export interface LinkPlan extends Omit<FieldPlan, 'stands'> {
  readonly byField: ReadonlyMap<string, FieldPlan>
  /** Every link of the record afterwards, of the fields that are not named too. */
  readonly after: readonly LinkAfter[]
  /** Of those that end and come back, the ones the engine had ended or brought back: the history says so again. */
  readonly byEngine: ReadonlySet<string>
  readonly changesNothing: boolean
}

type Written = Readonly<Record<string, JsonValue | null>>

/** Extra fields that are not written stay. */
const throughAfter = ({ through }: StandingLink, written: Written): JsonObject =>
  Object.fromEntries(
    Object.entries({ ...through, ...written }).filter(
      (e): e is [string, JsonValue] => e[1] !== null,
    ),
  )

const edited = (link: StandingLink, position: number, written: Written): LinkEdit => ({
  ...{ link, position },
  through: throughAfter(link, written),
})

const isChanged = ({ link, position, through }: LinkEdit): boolean =>
  position !== link.position || !sameValue(through, link.through)

const added = (field: string, entry: LinkEntry, position: number): NewLink => ({
  ...{ id: randomUUID(), field, to: entry.target, position },
  ...cellsOf(entry.through, entry.filled),
})

/** An entry of the request with the link it is, if it is one that stands, and its number. */
interface Matched {
  readonly entry: LinkEntry
  readonly link: StandingLink | null
  readonly position: number
}

function planOf(
  field: string,
  now: readonly StandingLink[],
  matched: readonly Matched[],
  {
    ended,
    moved = [],
  }: { readonly ended: readonly StandingLink[]; readonly moved?: readonly LinkEdit[] },
): FieldPlan {
  const edits = [
    ...moved,
    ...matched.flatMap(({ entry, link, position }) =>
      link === null ? [] : [edited(link, position, entry.through)],
    ),
  ]
  const fresh = matched.flatMap(({ entry, link, position }) =>
    link === null ? [added(field, entry, position)] : [],
  )
  const gone = new Set(ended)
  return {
    ...{ ended, added: fresh, edited: edits.filter(isChanged), back: [] },
    after: [
      ...now
        .filter((link) => !gone.has(link))
        .map(({ target, position }) => ({ field, target, position })),
      ...fresh.map(({ to, position }) => ({ field, target: to, position })),
    ],
    stands: matched.map(({ link }) => link),
  }
}

/** The numbers from 0 on that nobody has. */
function* freeNumbers(taken: ReadonlySet<number>): Generator<number, never> {
  for (let n = 0; ; n += 1) if (!taken.has(n)) yield n
}

function replaced(
  field: string,
  now: readonly StandingLink[],
  to: readonly LinkEntry[],
): FieldPlan {
  const seen = now.filter(({ isSeen }) => isSeen)
  const hidden = now.filter(({ isSeen }) => !isSeen)
  const byTarget = Map.groupBy(seen, ({ target }) => target)
  const numbers = freeNumbers(new Set(hidden.map(({ position }) => position)))
  const met = new Map<string, number>()
  const matched = to.map((entry): Matched => {
    // the n-th link to a record in the request is the n-th one that stands (links.ts)
    const nth = met.get(entry.target) ?? 0
    met.set(entry.target, nth + 1)
    const link = byTarget.get(entry.target)?.[nth] ?? null
    return { entry, link, position: numbers.next().value }
  })
  const kept = new Set(matched.map(({ link }) => link))
  return planOf(field, now, matched, { ended: seen.filter((link) => !kept.has(link)) })
}

type Edit = Extract<LinkChange, { readonly form: 'edit' }>

function listEdited(field: string, now: readonly StandingLink[], change: Edit): FieldPlan {
  const byId = new Map(now.map((link) => [link.id, link]))
  const ended = change.remove.flatMap((id) => byId.get(id) ?? [])
  const moved = change.update.flatMap(({ link: id, position, through }) => {
    const link = byId.get(id)
    return link === undefined ? [] : [edited(link, position ?? link.position, through)]
  })
  const placeOf = new Map(moved.map(({ link, position }) => [link, position]))
  const gone = new Set(ended)
  const taken = [
    ...now.filter((link) => !gone.has(link)).map((link) => placeOf.get(link) ?? link.position),
    ...change.add.flatMap(({ position }) => position ?? []),
  ]
  // those without a place come after all others
  let last = taken.reduce((max, position) => Math.max(max, position), -1)
  const matched = change.add.map((entry): Matched => {
    if (entry.position === null) last += 1
    return { entry, link: null, position: entry.position ?? last }
  })
  return planOf(field, now, matched, { ended, moved })
}

type Slots = Extract<LinkChange, { readonly form: 'slots' }>

function slotsSet(field: string, now: readonly StandingLink[], { set }: Slots): FieldPlan {
  const standing = Map.groupBy(now, ({ position }) => position)
  const entries = set.map(({ slot, to }) => {
    const there = standing.get(slot) ?? []
    const link = there.find(({ target }) => target === to?.target) ?? null
    return { slot, to, link, ended: there.filter((one) => one !== link) }
  })
  const matched = entries.flatMap(({ slot, to, link }): Matched[] =>
    to === null ? [] : [{ entry: to, link, position: slot }],
  )
  const plan = planOf(field, now, matched, { ended: entries.flatMap(({ ended }) => ended) })
  // by the place in the request: an emptied slot stands in the list as well
  return { ...plan, stands: entries.map(({ link }) => link) }
}

function planField(field: string, now: readonly StandingLink[], change: LinkChange): FieldPlan {
  switch (change.form) {
    case 'one': {
      const { to } = change
      const link = now.find(({ target }) => target === to?.target) ?? null
      const matched = to === null ? [] : [{ entry: to, link, position: link?.position ?? 0 }]
      return planOf(field, now, matched, { ended: now.filter((one) => one !== link) })
    }
    case 'replace':
      return replaced(field, now, change.to)
    case 'edit':
      return listEdited(field, now, change)
    case 'slots':
      return slotsSet(field, now, change)
  }
}

/** `now`: every live link of the record. */
export function planLinks(
  changes: ReadonlyMap<string, LinkChange>,
  now: readonly StandingLink[],
): LinkPlan {
  const byField = new Map(
    [...changes].map(([field, change]) => [
      field,
      planField(
        field,
        now.filter((link) => link.field === field),
        change,
      ),
    ]),
  )
  const plans = [...byField.values()]
  const [ended, fresh, edits] = [
    plans.flatMap((plan) => plan.ended),
    plans.flatMap((plan) => plan.added),
    plans.flatMap((plan) => plan.edited),
  ]
  return {
    ...{ byField, ended, added: fresh, edited: edits, back: [], byEngine: new Set<string>() },
    after: [
      ...now.filter(({ field }) => !byField.has(field)),
      ...plans.flatMap((plan) => plan.after),
    ].map(({ field, target, position }) => ({ field, target, position })),
    changesNothing: ended.length + fresh.length + edits.length === 0,
  }
}
