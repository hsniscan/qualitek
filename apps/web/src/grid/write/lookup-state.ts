import type { FieldOptions, ResolvedCells } from '../../api/records-client.ts'
import type { Fate } from './fate.ts'
import { givesOf } from './given.ts'
import { withoutGoneCarried } from './gone-cells.ts'
import {
  holdersOf,
  MISSING,
  named,
  unsharedOf,
  withShares,
  type LookedUp,
  type LookupQuestion,
  type Said,
} from './lookup.ts'
import { listed } from './pending-fate.ts'
import type { Pending, Queue, Trouble } from './pending.ts'
import { pauseAfter } from './schedule.ts'
import { busy, heard, MOST_FAULTS, type WriteState } from './write-state.ts'

// What the answer to a question of names changes (decision 0024, section 3): the fates are those of a write.

export function saidOf(answers: ResolvedCells['resolved'], of: LookedUp): readonly Said[] {
  return answers.map((answer) => {
    if ('id' in answer) return { id: answer.id, gives: givesOf(answer.gives) }
    if ('many' in answer) return { code: 'several_found' }
    return { code: 'elsewhere' in answer ? 'elsewhere' : MISSING[of] }
  })
}

/** Not of another number of them: nobody could say which is whose. */
export function resolvedNames(
  state: WriteState,
  question: LookupQuestion,
  { resolved }: Pick<ResolvedCells, 'resolved'>,
): WriteState {
  const of = question.ones[0]?.cells[0]?.look?.of ?? 'link'
  if (resolved.length !== question.texts.length)
    return listAll(heard(state), question, { code: 'program_error' })
  return { ...heard(state), queue: named(state.queue, question, saidOf(resolved, of)) }
}

export const sharedNames = (
  state: WriteState,
  question: LookupQuestion,
  { options }: Pick<FieldOptions, 'options'>,
): WriteState => {
  const asked = unsharedOf(state.queue, question)
  const said = asked.map((id) => {
    const one = options.find((option) => option.id === id)
    const { shares = false, gives, label: name } = one ?? {}
    return [id, { shares, gives: givesOf(gives), name }] as const
  })
  return { ...heard(state), queue: withShares(state.queue, new Map(said)) }
}

/** Those of the question that still wait for its answer. */
const waiting = (queue: Queue, { ones }: LookupQuestion): readonly Pending[] =>
  ones.flatMap(({ id }) =>
    queue.filter(
      (one) => one.id === id && one.phase === 'lookup' && holdersOf(queue, one).length === 0,
    ),
  )

const listAll = (state: WriteState, question: LookupQuestion, trouble: Trouble): WriteState => ({
  ...state,
  queue: waiting(state.queue, question).reduce((all, { id }) => {
    const one = all.find((other) => other.id === id)
    return one === undefined ? all : listed(all, one, trouble)
  }, state.queue),
})

/** The server failed: once more, and after some times it is listed. */
function failed(state: WriteState, question: LookupQuestion, now: number): WriteState {
  const asked = new Set(waiting(state.queue, question).map(({ id }) => id))
  const queue = state.queue.map((one) =>
    asked.has(one.id)
      ? { ...one, faults: one.faults + 1, notBefore: now + pauseAfter(one.faults + 1) }
      : one,
  )
  const over = queue.filter(({ id, faults }) => asked.has(id) && faults >= MOST_FAULTS)
  return listAll({ ...heard(state), queue }, { ...question, ones: over }, { code: 'server_error' })
}

export function unanswered(
  state: WriteState,
  question: LookupQuestion,
  fate: Exclude<Fate, { readonly is: 'wrote' | 'clash' }>,
  now: number,
): WriteState {
  switch (fate.is) {
    case 'again': {
      if (fate.why === 'fault') return failed(state, question, now)
      const silent = state.silent + 1
      return { ...state, silent, restUntil: Math.max(state.restUntil, now + pauseAfter(silent)) }
    }
    case 'busy':
      return busy(state, fate.seconds, now)
    case 'halt':
      return { ...state, halted: fate.code }
    case 'gone':
      // Of what is looked through, not of the record it was typed into: that may be there and open.
      return listAll(heard(state), question, { code: 'lookup_closed' })
    case 'refused': {
      const next = listAll(heard(state), question, { code: fate.trouble.code })
      const queue = withoutGoneCarried(next.queue)
      const isSilent = queue.length < next.queue.length
      return isSilent ? { ...next, queue, outdated: next.outdated + 1 } : next
    }
  }
}
