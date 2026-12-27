// How a person has arranged a table on their own screen (decision 0021 §2, "Kişisel düzen"): the body
// that saves it, and what of a saved one is told. Saving looks at the form alone: a column that is
// closed to the person and one that never was are taken alike, or the answer would say which it is.
// Reading goes through the table as this person has it now, so a name that is not in it is not told.
// Everybody finds the table in the arrangement of its definition (decision 0031, 6b-6): what is saved is
// only where the person differs from it, and holds for as long as that arrangement is the one it was made on.
import type { ViewDefinition } from '@qualitek/engine'
import { z } from 'zod'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'

/** Of the arrangement as it is stored, in bytes: a table of ninety columns takes a third of it. */
export const ARRANGEMENT_MAX_BYTES = 16 * 1024

export interface Arrangement {
  /** Which arrangement for everybody the person had on screen; null: nobody had made one. */
  readonly layout: string | null
  /** Paths of columns the person hides besides those that start hidden. */
  readonly hidden: readonly string[]
  /** Paths of columns that start hidden for everybody and that the person has opened. */
  readonly shown: readonly string[]
  /** Paths, every one the person knew when they last moved one; empty: as everybody has them. */
  readonly order: readonly string[]
  /** Ids of the upper headings whose group stands open, though it opens folded. */
  readonly open: readonly string[]
  /** Low rows. */
  readonly dense: boolean
}

/** What is told of it: a page that was opened before 6b-6 reads this too, and passes over what it does not know. */
export interface SeenArrangement {
  /** Every column that is hidden on the screen of this person, whoever hid it. */
  readonly hidden: readonly string[]
  readonly order: readonly string[]
  readonly open: readonly string[]
  readonly dense: boolean
  /** The arrangement for everybody is another one since, and what the person had hidden, opened or moved went with it. */
  readonly wasReset?: true
}

export interface ArrangementInput {
  /** Whom the page was opened by: another tab may have signed in as somebody else since. */
  readonly person: string
  readonly arrangement: Arrangement
}

/** Of paths and ids of a definition, without their grammar: what fits is no question of this route. */
const names = z.array(z.string().regex(/^[\x21-\x7e]{1,200}$/))
/** As the schema writes the id of an arrangement for everybody. */
const layoutId = z.string().regex(/^[0-9a-f]{12}$/)
/** A page that was opened before 6b-6 sends neither `layout` nor `shown`. */
const arrangement = z.strictObject({
  layout: layoutId.nullable().default(null),
  hidden: names,
  shown: names.default([]),
  order: names,
  open: names,
  dense: z.boolean(),
})

/** What is stored: '{}' for a table as its definition has it, which nobody has arranged for everybody. */
export const storedForm = (own: Arrangement): object => {
  const { layout, hidden, shown, order, open, dense } = own
  return {
    ...(layout === null ? {} : { layout }),
    ...(hidden.length === 0 ? {} : { hidden }),
    ...(shown.length === 0 ? {} : { shown }),
    ...(order.length === 0 ? {} : { order }),
    ...(open.length === 0 ? {} : { open }),
    ...(dense ? { dense } : {}),
  }
}

const invalid = (field: string, rule = 'invalid'): Validated<never> => ({
  ok: false,
  fields: [{ field, rule }],
})

/** `{ person, arrangement: { hidden, order, open, dense, layout?, shown? } }` */
export function validateArrangement(
  body: Readonly<Record<string, unknown>>,
): Validated<ArrangementInput> {
  const { person: who, arrangement: sent, ...others } = body
  const person = parseId(who)
  if (person === null) return invalid('person')
  // a name nobody knows may be anything, so it is not repeated
  if (Object.keys(others).length > 0) return invalid('?')
  const read = arrangement.safeParse(sent)
  if (!read.success) return invalid('arrangement')
  const size = Buffer.byteLength(JSON.stringify(storedForm(read.data)))
  if (size > ARRANGEMENT_MAX_BYTES) return invalid('arrangement', 'too_long')
  return { ok: true, value: { person, arrangement: read.data } }
}

/** A part that does not fit is as if it had not been saved: a table must open whatever is in there. */
const stored = z.object({
  layout: layoutId.nullable().catch(null).default(null),
  hidden: names.catch([]).default([]),
  shown: names.catch([]).default([]),
  order: names.catch([]).default([]),
  open: names.catch([]).default([]),
  dense: z.boolean().catch(false).default(false),
})

const storedOf = (data: unknown): Arrangement => stored.catch(stored.parse({})).parse(data)

/**
 * A request that was under way while the table was arranged for everybody must not take the place of what the person has
 * made on the new arrangement since. `layout`: the one everybody has now.
 */
export const comesTooLate = (
  sent: Arrangement,
  data: unknown,
  { layout }: Pick<ViewDefinition, 'layout'>,
): boolean => sent.layout !== layout && storedOf(data).layout === layout

/** Of a saved arrangement what this person sees of the table today; nothing says that more was saved. */
export function seenArrangement(
  data: unknown,
  { columns, layout }: Pick<ViewDefinition, 'columns' | 'layout'>,
): SeenArrangement {
  const saved = storedOf(data)
  const paths = new Set(columns.map(({ path }) => path))
  const groups = new Set(columns.flatMap(({ top }) => top?.id ?? []))
  const known = (all: readonly string[], seen: ReadonlySet<string>): readonly string[] => [
    ...new Set(all.filter((name) => seen.has(name))),
  ]
  const own = {
    hidden: known(saved.hidden, paths),
    shown: known(saved.shown, paths),
    order: known(saved.order, paths),
  }
  const holds = saved.layout === layout
  const { hidden, shown, order } = holds ? own : { hidden: [], shown: [], order: [] }
  const opened = new Set(shown)
  const starting = columns.flatMap((one) =>
    one.hidden === true && !opened.has(one.path) ? one.path : [],
  )
  const gone = new Set([...starting, ...hidden])
  // The columns that were left have gone since: the screen shows all of them rather than an empty table.
  const isEmpty = columns.every(({ path, frozen }) => frozen !== true && gone.has(path))
  const wasReset = !holds && Object.values(own).some((names) => names.length > 0)
  return {
    hidden: isEmpty ? [] : [...gone],
    order,
    open: known(saved.open, groups),
    dense: saved.dense,
    ...(wasReset ? { wasReset } : {}),
  }
}
