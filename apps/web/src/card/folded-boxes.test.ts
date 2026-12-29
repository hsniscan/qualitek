import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { foldedIn, foldedName, useFoldedBoxes, type FoldedBoxes } from './folded-boxes.ts'

// Which boxes a person has folded, in their own browser (decision 0032, "Parça K": D14).

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let folded: FoldedBoxes
let stop: () => void = () => undefined
const Card = ({ name }: { readonly name: string | null }): null => {
  const now = useFoldedBoxes(name)
  // eslint-disable-next-line react-hooks/globals -- what the test looks at
  folded = now
  return null
}
/** A page of its own: what is remembered on it goes with it. */
const open = (name: string | null): ((name: string | null) => void) => {
  const root = createRoot(document.createElement('div'))
  const show = (next: string | null): void => {
    act(() => {
      root.render(createElement(Card, { name: next }))
    })
  }
  show(name)
  stop = () => {
    act(() => {
      root.unmount()
    })
  }
  return show
}
const fold = (id: string, isFolded = true): void => {
  act(() => {
    folded.onFold(id, isFolded)
  })
}

const MINE = foldedName('ada', 'site', 'tree')
beforeEach(() => {
  window.localStorage.clear()
})
afterEach(() => {
  stop()
  vi.unstubAllGlobals()
})

describe('what is folded', () => {
  it('is there again on another page, by ids alone', () => {
    open(MINE)
    fold('rest')
    fold('group:sides')
    fold('rest', false)
    stop()
    open(MINE)
    expect(folded.ids).toEqual(['group:sides'])
    expect(Object.entries(window.localStorage)).toEqual([[MINE, '["group:sides"]']])
  })

  it('is of one person, one project and one type (D14)', () => {
    const show = open(MINE)
    fold('rest')
    for (const other of [
      foldedName('ece', 'site', 'tree'),
      foldedName('ada', 'yard', 'tree'),
      foldedName('ada', 'site', 'grove'),
      null,
    ]) {
      show(other)
      expect(folded.ids, String(other)).toEqual([])
    }
    show(MINE)
    expect(folded.ids).toEqual(['rest'])
  })

  it('stays when another tab of the browser folds a box too', () => {
    open(MINE)
    window.localStorage.setItem(MINE, '["custom"]')
    fold('rest')
    expect(foldedIn(MINE)).toEqual(['custom', 'rest'])
  })
})

describe('where the browser', () => {
  it('has something else under the name, nothing is folded, and it can be again', () => {
    for (const text of ['', '{', '7', 'null', '{"rest":true}', '[1,null]']) {
      window.localStorage.setItem(MINE, text)
      expect(foldedIn(MINE), text).toEqual([])
    }
    open(MINE)
    fold('rest')
    expect(foldedIn(MINE)).toEqual(['rest'])
  })

  it('keeps nothing, it is remembered as long as the page is there', () => {
    const closed = (): never => {
      throw new DOMException('closed', 'SecurityError')
    }
    for (const storage of [closed, () => ({ getItem: () => null, setItem: closed })]) {
      const name = foldedName('ada', String(storage), 'tree')
      const real = Object.getOwnPropertyDescriptor(window, 'localStorage')
      Object.defineProperty(window, 'localStorage', { configurable: true, get: storage })
      try {
        const show = open(name)
        fold('rest')
        show(MINE)
        show(name)
        expect(folded.ids).toEqual(['rest'])
        stop()
      } finally {
        if (real === undefined) Reflect.deleteProperty(window, 'localStorage')
        else Object.defineProperty(window, 'localStorage', real)
      }
    }
  })
})
