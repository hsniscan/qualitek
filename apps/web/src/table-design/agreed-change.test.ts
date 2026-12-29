import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiError, ApiResult } from '../api/contract.ts'
import {
  createAgreedChange,
  MOST_AGAIN,
  type AgreedChange,
  type Answer,
  type Request,
} from './agreed-change.ts'
import { no, yes } from './test-design.ts'

// The way of every change that is agreed to before it is made, over a change that is a word: what it is of, the way
// does not know. What it does to the panel of a table the tests of design-run.ts say.

type Told = ApiResult<Answer<string, string>>
interface Sent extends Request<string> {
  readonly confirmed: boolean
}
interface World {
  readonly way: AgreedChange<string>
  readonly sent: Sent[]
  /** What comes next, in turn; then the usual answer. */
  readonly answers: Told[]
  readonly reads: ApiResult<null>[]
  /** What became of it, in turn. */
  readonly heard: unknown[]
  readonly state: { version: number; isUnsettled: boolean; isOpen: boolean; isRefusedAll: boolean }
  /** What is wanted of each version, where that is another change. */
  readonly rebuilt: Map<number, string | null>
}

/** Every reading finds the next version. */
function world(): World {
  const state = { version: 1, isUnsettled: false, isOpen: true, isRefusedAll: false }
  const [sent, answers]: [Sent[], Told[]] = [[], []]
  const [reads, heard]: [World['reads'], World['heard']] = [[], []]
  const rebuilt: World['rebuilt'] = new Map()
  const way = createAgreedChange<string, string, string>({
    desk: {
      seen: () => state,
      set: ({ isUnsettled }) => {
        state.isUnsettled = isUnsettled
      },
      isOpen: () => state.isOpen,
      isRefusedAll: () => state.isRefusedAll,
      shut: (isUnsettled) => heard.push(['shut', isUnsettled]),
      leave: () => heard.push(['leave']),
      watched: (send) => send,
    },
    send: ({ id, baseVersionId, change }, confirmed) => {
      sent.push({ id, baseVersionId, change, confirmed })
      const usual: Answer<string, string> = confirmed
        ? { result: 'applied', change: `${change} is done` }
        : { result: 'effect', effect: `what ${change} does` }
      return Promise.resolve(answers.shift() ?? yes(usual))
    },
    now: (change) => {
      const next = rebuilt.get(state.version)
      if (next === null) return null
      return { change: next ?? change, baseVersionId: `version-${String(state.version)}` }
    },
    read: () => {
      state.version += 1
      return Promise.resolve(reads.shift() ?? yes(null))
    },
    show: (_, effect, isAgain) => heard.push(['show', effect, isAgain]),
    finish: (done, _, effect) => heard.push(['finish', done, effect]),
    refused: ({ code }: ApiError, change, isAgreed) =>
      heard.push(['refused', code, change, isAgreed]),
    isShownAnew: ({ code }) => code === 'validation_failed',
    unknown: (change) => {
      state.isUnsettled = true
      heard.push(['unknown', change])
    },
  })
  return { way, sent, answers, reads, heard, state, rebuilt }
}

/** Long enough for every wait and for asking once more. */
const LONG = 60_000
const over = async (what: Promise<void>): Promise<void> => {
  await vi.advanceTimersByTimeAsync(LONG)
  await what
}
async function shown(): Promise<World> {
  const one = world()
  await over(one.way.ask('red'))
  return one
}
const ids = ({ sent }: World): number => new Set(sent.map(({ id }) => id)).size

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('a change that is agreed to before it is made', () => {
  it('is asked for first, and then done by the same request', async () => {
    const one = await shown()
    expect(one.sent.map(({ confirmed }) => confirmed)).toEqual([false])
    expect(one.way.change()).toBe('red')
    await over(one.way.agree())
    expect(one.sent[1]).toEqual({ ...one.sent[0], confirmed: true })
    expect(one.heard).toEqual([
      ['show', 'what red does', false],
      ['finish', 'red is done', 'what red does'],
    ])
    expect(one.way.change()).toBeNull()
  })

  it('is not sent as agreed to before a summary was shown, or once that was put away', async () => {
    const one = world()
    await over(one.way.agree())
    expect(one.sent).toEqual([])
    await over(one.way.ask('red'))
    one.way.forget()
    await over(one.way.agree())
    expect(one.sent.map(({ confirmed }) => confirmed)).toEqual([false])
  })

  it('is the same request when it is asked for again, and another one when it is another change', async () => {
    const one = await shown()
    await over(one.way.ask('red'))
    expect(ids(one)).toBe(1)
    await over(one.way.ask('blue'))
    expect(ids(one)).toBe(2)
    one.way.amend('green')
    await over(one.way.agree())
    expect(ids(one)).toBe(3)
    expect(one.sent.at(-1)).toMatchObject({ change: 'green', confirmed: true })
  })
})

describe('the definition is another one by now', () => {
  it('while it is asked for: it is read, and the same change is asked for of that', async () => {
    const one = world()
    one.answers.push(no('definition_changed'))
    await over(one.way.ask('red'))
    expect(one.sent.map(({ baseVersionId }) => baseVersionId)).toEqual(['version-1', 'version-2'])
    expect(ids(one)).toBe(1)
    expect(one.heard).toEqual([['show', 'what red does', false]])
  })

  it('and the change is another one with it: that is another request, and that one is agreed to', async () => {
    const one = world()
    one.answers.push(no('definition_changed'))
    one.rebuilt.set(2, 'dark red')
    await over(one.way.ask('red'))
    expect(one.sent.map(({ change }) => change)).toEqual(['red', 'dark red'])
    expect(ids(one)).toBe(2)
    await over(one.way.agree())
    expect(one.sent[2]).toEqual({ ...one.sent[1], confirmed: true })
  })

  it('and it cannot be asked for any more: nothing else is sent', async () => {
    const one = world()
    one.answers.push(no('definition_changed'))
    one.rebuilt.set(2, null)
    await over(one.way.ask('red'))
    expect([one.sent.length, one.heard]).toEqual([1, []])
  })

  it('after it was agreed to: the summary is shown again, and nothing is done until that is agreed to', async () => {
    const one = await shown()
    one.answers.push(no('definition_changed'))
    await over(one.way.agree())
    expect(one.sent.map(({ confirmed }) => confirmed)).toEqual([false, true, false])
    expect(one.heard).toEqual([
      ['show', 'what red does', false],
      ['show', 'what red does', true],
    ])
    await over(one.way.agree())
    expect(one.sent.at(-1)).toMatchObject({ baseVersionId: 'version-2', confirmed: true })
    expect(one.heard.at(-1)).toEqual(['finish', 'red is done', 'what red does'])
  })

  it('again and again: that is said after a while', async () => {
    const one = world()
    one.answers.push(...Array.from({ length: 9 }, () => no('definition_changed')))
    await over(one.way.ask('red'))
    expect(one.sent).toHaveLength(MOST_AGAIN + 1)
    expect(one.heard).toEqual([['refused', 'definition_changed', 'red', false]])
  })

  it('and it cannot be read: that is said, before it was agreed to and after', async () => {
    const one = await shown()
    one.answers.push(no('definition_changed'), no('definition_changed'))
    one.reads.push(no('network_error'), no('network_error'))
    await over(one.way.agree())
    await over(one.way.ask('red'))
    expect(one.heard.slice(1)).toEqual([
      ['refused', 'network_error', 'red', true],
      ['refused', 'network_error', 'red', false],
    ])
  })
})

describe('the answer is lost', () => {
  it('it is sent once more by itself, as it was', async () => {
    const one = await shown()
    one.answers.push(no('network_error'))
    await over(one.way.agree())
    expect(one.sent[2]).toEqual(one.sent[1])
    expect(one.heard.at(-1)).toEqual(['finish', 'red is done', 'what red does'])
  })

  it('and again: nobody knows, and agreeing again sends the same request', async () => {
    const one = await shown()
    one.answers.push(no('network_error'), no('network_error'))
    await over(one.way.agree())
    expect(one.heard.at(-1)).toEqual(['unknown', 'red'])
    // Said before the server looks whether it was done: that does not say what became of it.
    one.answers.push(no('project_archived'))
    await over(one.way.agree())
    expect(one.heard.at(-1)).toEqual(['unknown', 'red'])
    await over(one.way.agree())
    expect(one.heard.at(-1)).toEqual(['finish', 'red is done', 'what red does'])
    expect(ids(one)).toBe(1)
  })

  it('and it was done: the first question says so', async () => {
    const one = await shown()
    one.answers.push(yes({ result: 'applied', change: 'red was done' }))
    await over(one.way.ask('red'))
    expect(one.heard.at(-1)).toEqual(['finish', 'red was done', 'what red does'])
    expect(one.way.change()).toBeNull()
  })
})

describe('it is refused', () => {
  it('that is said, and the summary can still be agreed to', async () => {
    const one = await shown()
    one.state.isUnsettled = true
    one.answers.push(no('column_rejected'))
    await over(one.way.agree())
    expect(one.heard.at(-1)).toEqual(['refused', 'column_rejected', 'red', true])
    expect([one.state.isUnsettled, one.way.change()]).toEqual([false, 'red'])
  })

  it('for what another summary says: that one is shown, of the same version', async () => {
    const one = await shown()
    one.answers.push(no('validation_failed'))
    await over(one.way.agree())
    expect(one.sent.map(({ confirmed }) => confirmed)).toEqual([false, true, false])
    expect(one.sent[2]?.baseVersionId).toBe('version-1')
    expect(one.heard.at(-1)).toEqual(['show', 'what red does', true])
  })

  it('because somebody else is here: they are led away, before it was agreed to and after', async () => {
    const one = await shown()
    one.answers.push(no('person_changed'), no('person_changed'))
    await over(one.way.agree())
    await over(one.way.ask('red'))
    expect(one.heard.slice(1)).toEqual([['leave'], ['leave']])
  })

  it('because nobody is signed in: they stay, and it is known whether it may have been done', async () => {
    const one = await shown()
    one.answers.push(no('not_authenticated'))
    await over(one.way.agree())
    expect([one.heard.length, one.state.isUnsettled]).toEqual([1, false])
    one.answers.push(no('network_error'), no('not_authenticated'))
    await over(one.way.agree())
    expect([one.heard.length, one.state.isUnsettled]).toEqual([1, true])
  })

  it('and they may no more: it is shut, whatever this answer says', async () => {
    const one = await shown()
    one.state.isRefusedAll = true
    await over(one.way.ask('red'))
    await over(one.way.agree())
    one.answers.push(no('network_error'), no('network_error'))
    await over(one.way.agree())
    expect(one.heard.slice(1)).toEqual([
      ['shut', undefined],
      ['shut', false],
      ['shut', true],
    ])
  })

  it('or nobody waits for it any more: nothing is said', async () => {
    const one = await shown()
    const asking = one.way.agree()
    one.state.isOpen = false
    await over(asking)
    await over(one.way.ask('red'))
    expect([one.sent.length, one.heard.length]).toEqual([2, 1])
  })
})
