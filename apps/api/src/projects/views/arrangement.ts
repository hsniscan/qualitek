// How a person has arranged a table on their own screen (decision 0021 §2, "Kişisel düzen"): the body
// that saves it, and what of a saved one is told. Saving looks at the form alone: a column that is
// closed to the person and one that never was are taken alike, or the answer would say which it is.
// Reading goes through the table as this person has it now, so a name that is not in it is not told.
import type { ViewDefinition } from '@qualitek/engine'
import { z } from 'zod'
import { parseId } from '../ids.ts'
import type { Validated } from '../project-route.ts'

/** Of the arrangement as it is stored, in bytes: a table of ninety columns takes a third of it. */
export const ARRANGEMENT_MAX_BYTES = 16 * 1024

export interface Arrangement {
  /** Paths of columns. */
  readonly hidden: readonly string[]
  /** Paths, every one the person knew when they last moved one; empty: as the definition has them. */
  readonly order: readonly string[]
  /** Ids of the upper headings whose group stands open, though it opens folded. */
  readonly open: readonly string[]
  /** Low rows. */
  readonly dense: boolean
}

export interface ArrangementInput {
  /** Whom the page was opened by: another tab may have signed in as somebody else since. */
  readonly person: string
  readonly arrangement: Arrangement
}

/** Of paths and ids of a definition, without their grammar: what fits is no question of this route. */
const names = z.array(z.string().regex(/^[\x21-\x7e]{1,200}$/))
const arrangement = z.strictObject({
  hidden: names,
  order: names,
  open: names,
  dense: z.boolean(),
})

/** What is stored: '{}' for a table as its definition has it. */
export const storedForm = ({ hidden, order, open, dense }: Arrangement): object => ({
  ...(hidden.length === 0 ? {} : { hidden }),
  ...(order.length === 0 ? {} : { order }),
  ...(open.length === 0 ? {} : { open }),
  ...(dense ? { dense } : {}),
})

const invalid = (field: string, rule = 'invalid'): Validated<never> => ({
  ok: false,
  fields: [{ field, rule }],
})

/** `{ person, arrangement: { hidden, order, open, dense } }` */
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
  hidden: names.catch([]).default([]),
  order: names.catch([]).default([]),
  open: names.catch([]).default([]),
  dense: z.boolean().catch(false).default(false),
})

/** Of a saved arrangement what this person sees of the table today; nothing says that more was saved. */
export function seenArrangement(
  data: unknown,
  { columns }: Pick<ViewDefinition, 'columns'>,
): Arrangement {
  const { hidden, order, open, dense } = stored.catch(stored.parse({})).parse(data)
  const paths = new Set(columns.map(({ path }) => path))
  const groups = new Set(columns.flatMap(({ top }) => top?.id ?? []))
  const known = (all: readonly string[], seen: ReadonlySet<string>): readonly string[] => [
    ...new Set(all.filter((name) => seen.has(name))),
  ]
  return {
    hidden: known(hidden, paths),
    order: known(order, paths),
    open: known(open, groups),
    dense,
  }
}
