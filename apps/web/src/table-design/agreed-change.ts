import type { ApiError, ApiResult } from '../api/contract.ts'
import { askPatiently } from '../modules/patience.ts'
import { askSurely } from '../modules/sure-request.ts'

// A change for everybody that is agreed to before it is made (decision 0031, section 5). It goes out twice: first to ask
// what it does, then, once the person has read that, to be done. Nothing is written by the first. What is agreed to is
// what was read: a definition that has become another one meanwhile brings them back to the summary, never past it. The
// same change is always the same request, so that it is done once whatever becomes of the answers. What is changed, and
// what is shown of it, only the caller knows.

/** So often in a row it is another definition by the time it is asked for; then it is said. */
export const MOST_AGAIN = 3

export type Answer<Effect, Done> =
  | { readonly result: 'effect'; readonly effect: Effect }
  | { readonly result: 'applied'; readonly change: Done }

/** A change, and the version of the definition it is made to. */
export interface Wanted<Change> {
  readonly change: Change
  readonly baseVersionId: string
}
export interface Request<Change> extends Wanted<Change> {
  /** Sent again under the same one, it is still done once. */
  readonly id: string
}

/** What is asked for is a part of what somebody looks at. */
export interface AgreedDesk {
  readonly seen: () => { readonly isUnsettled: boolean }
  readonly set: (part: {
    readonly work?: null
    readonly isWaiting?: false
    readonly isUnsettled: boolean
  }) => void
  /** Somebody waits for what is asked. */
  readonly isOpen: () => boolean
  /** An answer has said that they may no more, whatever came before it. */
  readonly isRefusedAll: () => boolean
  readonly shut: (isUnsettled?: boolean) => void
  /** Somebody else is here. */
  readonly leave: () => void
  readonly watched: <T>(send: () => Promise<ApiResult<T>>) => () => Promise<ApiResult<T>>
}

export interface AgreedChangeOptions<Change, Effect, Done> {
  readonly desk: AgreedDesk
  readonly send: (
    request: Request<Change>,
    confirmed: boolean,
  ) => Promise<ApiResult<Answer<Effect, Done>>>
  /** What is asked for, of what was read last; null: that cannot be asked for any more, which is said there. */
  readonly now: (change: Change) => Wanted<Change> | null
  /** Reads anew what the change is made to. Null: nobody waits for it any more. */
  readonly read: (change: Change) => Promise<ApiResult<unknown> | null>
  /** Shows the summary. `isAgain`: they were shown another one before. */
  readonly show: (change: Change, effect: Effect, isAgain: boolean) => void
  /** It is done. `effect`: as the summary had it, if there was one. */
  readonly finish: (done: Done, change: Change, effect: Effect | null) => void
  /** `isAgreed`: it was refused after they had agreed to it, and not while it was asked what it does. */
  readonly refused: (error: ApiError, change: Change, isAgreed: boolean) => void
  /** Refused after it was agreed to, for a reason that another summary says. */
  readonly isShownAnew: (error: ApiError, change: Change) => boolean
  /** Refused for what it is made to is something else by now: that is read anew. Left out: definition_changed alone. */
  readonly isReadAnew?: (error: ApiError) => boolean
  /** No answer came: it may have been done. */
  readonly unknown: (change: Change) => void
}

export interface AgreedChange<Change> {
  /** Asks what it does, of the definition as it is by now. */
  readonly ask: (change: Change) => Promise<void>
  /** Has that done whose summary was shown. */
  readonly agree: () => Promise<void>
  /** What would be agreed to; null: no summary was shown. */
  readonly change: () => Change | null
  /** Another one under the same summary: it is another request. */
  readonly amend: (change: Change) => void
  readonly forget: () => void
}

export function createAgreedChange<Change, Effect, Done>({
  desk,
  send,
  now,
  read,
  show,
  finish,
  refused,
  isShownAnew,
  isReadAnew = ({ code }) => code === 'definition_changed',
  unknown,
}: AgreedChangeOptions<Change, Effect, Done>): AgreedChange<Change> {
  interface Asked extends Request<Change> {
    readonly effect: Effect
  }
  let asked: Asked | null = null
  const isSame = (one: Change, other: Change): boolean =>
    JSON.stringify(one) === JSON.stringify(other)

  const ask = async (wanted: Change, isAgain: boolean): Promise<void> => {
    let change = wanted
    let id = asked !== null && isSame(asked.change, change) ? asked.id : crypto.randomUUID()
    for (let left = MOST_AGAIN; ; left -= 1) {
      const next = now(change)
      if (next === null) return
      if (!isSame(next.change, change)) id = crypto.randomUUID()
      change = next.change
      const request = { id, baseVersionId: next.baseVersionId, change }
      const result = await askPatiently(
        desk.watched(() => send(request, false)),
        desk.isOpen,
      )
      if (result === null) return
      if (desk.isRefusedAll()) {
        desk.shut()
        return
      }
      if (result.ok) {
        if (result.data.result === 'effect') {
          const { effect } = result.data
          asked = { ...request, effect }
          show(change, effect, isAgain)
          return
        }
        // It was done after all, by a request whose answer was lost.
        const effect = asked?.effect ?? null
        asked = null
        finish(result.data.change, change, effect)
        return
      }
      const { error } = result
      if (error.code === 'person_changed') {
        desk.leave()
        return
      }
      if (!isReadAnew(error) || left === 0) {
        refused(error, change, false)
        return
      }
      const anew = await read(change)
      if (anew === null) return
      if (!anew.ok) {
        refused(anew.error, change, false)
        return
      }
    }
  }

  const save = async ({ effect, ...request }: Asked): Promise<void> => {
    const { change } = request
    const outcome = await askSurely(
      desk.watched(() => send(request, true)),
      desk.seen().isUnsettled,
    )
    if (!desk.isOpen()) return
    if (desk.isRefusedAll()) {
      desk.shut(outcome.is === 'unknown')
    } else if (outcome.is === 'unknown') {
      unknown(change)
    } else if (outcome.is === 'session') {
      desk.set({ work: null, isWaiting: false, isUnsettled: outcome.mayBeDone })
      // That nobody is signed in whoever draws the page has heard as well.
      if (outcome.whose === 'other') desk.leave()
    } else if (outcome.is === 'done') {
      if (outcome.data.result !== 'applied') return
      asked = null
      finish(outcome.data.change, change, effect)
    } else {
      const { error } = outcome
      desk.set({ isUnsettled: false })
      if (isShownAnew(error, change)) {
        await ask(change, true)
        return
      }
      if (!isReadAnew(error)) {
        refused(error, change, true)
        return
      }
      const anew = await read(change)
      if (anew === null) return
      if (anew.ok) await ask(change, true)
      else refused(anew.error, change, true)
    }
  }

  return {
    ask: (change) => ask(change, false),
    agree: async () => {
      if (asked !== null) await save(asked)
    },
    change: () => asked?.change ?? null,
    amend: (change) => {
      asked = asked && { ...asked, id: crypto.randomUUID(), change }
    },
    forget: () => {
      asked = null
    },
  }
}
