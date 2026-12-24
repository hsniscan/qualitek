import type { FieldOptions } from '../../api/records-client.ts'
import type { Fate } from './fate.ts'
import { unanswered } from './lookup-state.ts'
import type { Queue } from './pending.ts'
import { heard, type WriteState } from './write-state.ts'

// What a record is called that was chosen from a list (decision 0024, sections 3 and 4). Its name is not kept in the
// tab: a page that is loaded again has its id, and the text that was typed to find it. That may be the number of
// another one, so the server is asked what it is called, and until then nothing else is said to be it.

export interface NamesQuestion {
  readonly view: string
  readonly path: string
  readonly ids: readonly string[]
  /** Of a cell nobody writes into: asked for as a filter does. */
  readonly isFixed?: true
}

/** As many as the server takes in one question. */
const MOST_IDS = 100

interface Unnamed {
  readonly view: string
  readonly path: string
  readonly id: string
  readonly isFixed: boolean
}
const unnamedOf = (queue: Queue): readonly Unnamed[] =>
  queue.flatMap(({ view, cells }) =>
    cells.flatMap(({ look, shown, isFixed = false }) => {
      const id = look?.isChosen === true && shown === undefined ? look.parts[0]?.id : undefined
      return look === undefined || id === undefined ? [] : [{ view, path: look.path, id, isFixed }]
    }),
  )

/** Of one column at a time. */
export function namesQuestion({ queue, nameless }: WriteState): NamesQuestion | null {
  const unnamed = unnamedOf(queue).filter(({ id }) => !nameless.has(id))
  const [first] = unnamed
  if (first === undefined) return null
  const { view, path } = first
  const same = unnamed.filter((one) => one.view === view && one.path === path)
  return {
    ...{ view, path, ids: [...new Set(same.map(({ id }) => id))].slice(0, MOST_IDS) },
    ...(first.isFixed ? { isFixed: true } : {}),
  }
}

/** Not asked again until the rights or the definition change. */
const givenUp = (state: WriteState, ids: readonly string[]): WriteState => ({
  ...state,
  nameless: new Set([...state.nameless, ...ids]),
})

export function nameChosen(
  state: WriteState,
  { ids }: NamesQuestion,
  { options }: Pick<FieldOptions, 'options'>,
): WriteState {
  const names = new Map(options.map(({ id, label }) => [id, label]))
  const queue = state.queue.map((one) => {
    const cells = one.cells.map((cell) => {
      const id = cell.look?.isChosen === true ? cell.look.parts[0]?.id : undefined
      const name = id === undefined || cell.shown !== undefined ? undefined : names.get(id)
      return name === undefined ? cell : { ...cell, shown: name }
    })
    return cells.every((cell, at) => cell === one.cells[at]) ? one : { ...one, cells }
  })
  const unknown = ids.filter((id) => !names.has(id))
  return givenUp({ ...heard(state), queue }, unknown)
}

const NOTHING_ASKED = { view: '', path: '', ones: [], texts: [] }

/** Nothing is lost without the name: only a server that cannot answer now is asked once more. */
export function chosenUnnamed(
  state: WriteState,
  { ids }: NamesQuestion,
  fate: Exclude<Fate, { readonly is: 'wrote' | 'clash' }>,
  now: number,
): WriteState {
  const isLater =
    fate.is === 'busy' || fate.is === 'halt' || (fate.is === 'again' && fate.why === 'offline')
  if (isLater) return unanswered(state, NOTHING_ASKED, fate, now)
  return givenUp(heard(state), ids)
}
