import { z } from 'zod/mini'
import { cardIn, currentState, matchPath, type CardAt } from '../routing/routing.ts'

// What a card leaves in its entry of the history (decision 0032, section 4): ids, how far back it was opened, and who
// did. No number and no name, for the next person at the computer has the same history. The record itself stands in
// the address.

const at = z.object({ type: z.string(), id: z.string() })
const stepSchema = z.object({
  person: z.string(),
  /** So many entries back the first card of this chain, or the table under it, stands. */
  depth: z.number().check(z.int(), z.minimum(1)),
  /** What stands there: the table at its own address or at that of its module, or a card that came with a link. */
  base: z.enum(['table', 'module', 'card']),
  /** The record it was opened from; null: from the table. */
  from: z.nullable(at),
})
export type CardStep = z.infer<typeof stepSchema>

/** Null: the entry has none, or it is of somebody else: then the card is as one that came with a link. */
export function readStep(state: unknown, person: string): CardStep | null {
  const parsed = stepSchema.safeParse(cardIn(state))
  return parsed.success && parsed.data.person === person ? parsed.data : null
}

/** The entry of the history the page is at. */
export interface Entry {
  readonly path: string
  readonly state: unknown
}
export const entryNow = (): Entry => ({ path: window.location.pathname, state: currentState() })

const MODULE = '/projects/:project/m/:module'
const TABLE = `${MODULE}/:view`
const CARD = `${TABLE}/r/:type/:id`

export interface TableAt {
  readonly projectId: string
  readonly moduleId: string
  readonly viewId: string | null
  readonly card: CardAt | null
}
function tableAt(path: string): TableAt | null {
  const found = [CARD, TABLE, MODULE].map((one) => matchPath(one, path)).find((one) => one !== null)
  if (found == null) return null
  const { project = '', module = '', view, type, id } = found
  return {
    ...{ projectId: project, moduleId: module, viewId: view ?? null },
    card: type === undefined || id === undefined ? null : { type, id },
  }
}

const isOverModule = ({ state }: Entry): boolean => {
  const parsed = stepSchema.safeParse(cardIn(state))
  return parsed.success && parsed.data.base === 'module'
}

/**
 * Both are of the same table, and one of them has a card beside it. The address of a module names no table: it is that
 * of the card that was opened there, which says so.
 */
export function isBesideCard(before: Entry, now: Entry): boolean {
  const [was, is] = [tableAt(before.path), tableAt(now.path)]
  if (was === null || is === null || (was.card === null && is.card === null)) return false
  if (was.projectId !== is.projectId || was.moduleId !== is.moduleId) return false
  if (was.viewId === is.viewId) return true
  return (was.viewId === null && isOverModule(now)) || (is.viewId === null && isOverModule(before))
}
