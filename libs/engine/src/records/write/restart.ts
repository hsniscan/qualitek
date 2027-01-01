/**
 * What the database says when somebody else was in the way (decision 0019 §4, "Yeniden başlatan nedenler"). Every
 * statement of a write runs through here; an error that is none of these stays what it is.
 */
import { RestartScope } from '@qualitek/db/query'
import type { RestartReason } from '@qualitek/db/query'

/** The id of a new record is that of another one, perhaps in a project the person cannot know of. Nothing was written. */
export class IdTakenError extends Error {
  override readonly name = 'IdTakenError'
  constructor(options?: ErrorOptions) {
    super('a new record has an id that is taken', options)
  }
}

/** Unique indexes that two writers may meet in; what the other one wrote is found by the next run. */
const RACES: readonly unknown[] = [
  'record_key_match_live',
  'record_assignment_live',
  'value_proposal_open_once',
]

function reasonOf({
  code,
  constraint,
}: {
  code?: unknown
  constraint?: unknown
}): RestartReason | null {
  if (code === '55P03') return 'locked'
  if (code === '40P01') return 'deadlock'
  return code === '23505' && RACES.includes(constraint) ? 'raced' : null
}

export async function restarting<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (!(error instanceof Error) || error instanceof RestartScope) throw error
    const told = error as { code?: unknown; constraint?: unknown }
    const reason = reasonOf(told)
    if (reason !== null) throw new RestartScope(reason, { cause: error })
    if (told.code === '23505' && told.constraint === 'record_pkey')
      throw new IdTakenError({ cause: error })
    throw error
  }
}
