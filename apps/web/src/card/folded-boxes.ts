import { useCallback, useMemo, useState } from 'react'

// The boxes of a card a person has folded, for their own eyes alone (decision 0032, "Parça K"): kept in their browser by
// person, project and type of record. Only ids are written, never a name or a value: at a computer several people use,
// what is kept stays there after them.

const KEPT = 'qualitek:folded:'

export const foldedName = (person: string, project: string, type: string): string =>
  `${KEPT}${person}:${project}:${type}`

/** Where the browser keeps nothing it is remembered as long as the page is there. */
const onPage = new Map<string, string>()

/** Reading window.localStorage alone throws where the browser blocks it. */
function textOf(name: string): string | null {
  const own = onPage.get(name)
  if (own !== undefined) return own
  try {
    return window.localStorage.getItem(name)
  } catch {
    return null
  }
}

/** Of what is no list of ids none is folded. */
export function foldedIn(name: string): readonly string[] {
  try {
    const ids: unknown = JSON.parse(textOf(name) ?? '[]')
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function keep(name: string, ids: readonly string[]): void {
  const text = JSON.stringify(ids)
  try {
    window.localStorage.setItem(name, text)
    onPage.delete(name)
  } catch {
    onPage.set(name, text)
  }
}

export interface FoldedBoxes {
  readonly ids: readonly string[]
  /** It keeps its identity on one card. */
  readonly onFold: (id: string, isFolded: boolean) => void
}

/** Of one box. */
export interface Fold {
  readonly isFolded: boolean
  readonly onTurn: () => void
}

export function foldOf({ ids, onFold }: FoldedBoxes, id: string): Fold {
  const isFolded = ids.includes(id)
  return {
    isFolded,
    onTurn: () => {
      onFold(id, !isFolded)
    },
  }
}

const idsOf = (name: string | null): readonly string[] => (name === null ? [] : foldedIn(name))

/** `name` null: it is not known yet whose card it is, or of what. */
export function useFoldedBoxes(name: string | null): FoldedBoxes {
  const [now, setNow] = useState(() => ({ name, ids: idsOf(name) }))
  if (now.name !== name) setNow({ name, ids: idsOf(name) })
  const { ids } = now
  const onFold = useCallback(
    (id: string, isFolded: boolean) => {
      if (name === null) return
      // As they are kept by now: another tab of the browser may have folded one.
      const others = foldedIn(name).filter((one) => one !== id)
      const next = isFolded ? [...others, id] : others
      keep(name, next)
      setNow({ name, ids: next })
    },
    [name],
  )
  return useMemo(() => ({ ids, onFold }), [ids, onFold])
}
