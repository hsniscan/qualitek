import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { TableView } from '../api/views-client.ts'
import type { TableQuery } from '../grid/filters/query.ts'
import {
  currentLocation,
  currentState,
  modulePath,
  navigate,
  resolveRoute,
  useLocation,
  type CardAt,
} from '../routing/routing.ts'
import { ACCOUNT_A, PROJECT_1 } from '../test/fixtures.ts'
import { flush, goBack } from '../test/harness.tsx'
import { useCardPlace, type CardPlace } from './use-card-place.ts'
import { useKeptQuery, type KeptQuery } from './use-kept-query.ts'

// The way of a card through the history of the browser, with the table whose search and order stand in the same
// entries (decision 0032, section 4). Lifts, of which the program has never heard.

const MODULE = modulePath(PROJECT_1, 'lifts')
const TABLE = modulePath(PROJECT_1, 'lifts', 'lift_list')
const [A, B, C] = ['a', 'b', 'c'].map((one) => ({
  type: 'lift',
  id: ACCOUNT_A.replace(/^./, one),
})) as [CardAt, CardAt, CardAt]
const HALL: CardAt = { type: 'hall', id: ACCOUNT_A }
const view = {
  ...{ id: 'lift_list', search: true, saved: [], filters: [] },
  columns: [{ path: 'load', type: 'number', sort: true, label: {}, name: {} }],
} as unknown as TableView

let root: Root
let place: CardPlace
let kept: KeptQuery
let queries: Set<TableQuery>

function Page({ person }: { readonly person: string }): ReactElement | null {
  const { page } = resolveRoute(useLocation(), 'signedIn')
  const card = page.name === 'projectModule' ? page.card : null
  const at = { projectId: PROJECT_1, moduleId: 'lifts', viewId: 'lift_list' }
  const own = [useCardPlace({ ...at, person, card }), useKeptQuery(person, view)] as const
  tell(...own)
  return null
}
const tell = (one: CardPlace, other: KeptQuery): void => {
  place = one
  kept = other
  queries.add(other.query)
}

const start = (
  address: string,
  { person = 'me', state }: { readonly person?: string; readonly state?: unknown } = {},
): void => {
  window.history.pushState(null, '', '/before')
  window.history.pushState(state, '', address)
  act(() => {
    root.render(<Page person={person} />)
  })
}
beforeEach(() => {
  queries = new Set()
  root = createRoot(document.createElement('div'))
})
afterEach(() => {
  act(() => {
    root.unmount()
  })
})
const does = async (what: () => void): Promise<void> => {
  act(what)
  await flush()
}
const search = (text: string): Promise<void> =>
  does(() => {
    kept.onQuery({ ...kept.query, search: text })
  })
const path = (): string => window.location.pathname

describe('a card that was opened from the table', () => {
  it.each([MODULE, TABLE])(
    'is a step of the back button, and does not come again after it: %s',
    async (address) => {
      start(address)
      await does(() => {
        place.open(A)
      })
      expect(place.at).toEqual(A)
      expect(path()).toBe(place.hrefOf(A))
      await goBack()
      expect([path(), place.at]).toEqual([address, null])
      await goBack()
      expect(path()).toBe('/before')
    },
  )

  it.each([
    ['a row', (): void => undefined, 0],
    [
      'two linked records',
      (): void => {
        place.openLinked(HALL)
      },
      2,
    ],
  ])(
    'closed from %s it leads to the table, and the page before is behind that',
    async (_, step) => {
      start(MODULE)
      await does(() => {
        place.open(A)
      })
      await does(step)
      if (place.isLinked)
        await does(() => {
          place.openLinked(B)
        })
      await does(() => {
        // Pressed twice it does not lead further.
        place.close()
        place.close()
      })
      expect([path(), place.at]).toEqual([MODULE, null])
      await goBack()
      expect(path()).toBe('/before')
    },
  )

  it('goes with the row without a step', async () => {
    start(TABLE)
    await does(() => {
      place.open(A)
    })
    const { length } = window.history
    await does(() => {
      place.follow(B)
    })
    await does(() => {
      place.open(C)
    })
    expect(window.history.length).toBe(length)
    expect(place.at).toEqual(C)
    await goBack()
    expect([path(), place.at]).toEqual([TABLE, null])
  })

  it('does not come by a row alone', async () => {
    start(TABLE)
    await does(() => {
      place.follow(A)
    })
    expect(path()).toBe(TABLE)
  })
})

describe('a linked record', () => {
  it('says where it came from, and both ways back lead there', async () => {
    start(TABLE)
    await does(() => {
      place.open(A)
    })
    for (const back of [goBack, (): Promise<void> => does(place.back)]) {
      await does(() => {
        place.openLinked(HALL)
      })
      expect(place).toMatchObject({ at: HALL, from: A, isLinked: true, canGoBack: true })
      await back()
      expect(place).toMatchObject({ at: A, from: null, isLinked: false })
    }
  })

  it('ends with another row, and closing still leads to the table', async () => {
    start(TABLE)
    await does(() => {
      place.open(A)
    })
    await does(() => {
      place.openLinked(HALL)
    })
    await does(() => {
      place.follow(B)
    })
    expect(place).toMatchObject({ at: B, isLinked: false })
    await does(() => {
      place.close()
    })
    expect(path()).toBe(TABLE)
    await goBack()
    expect(path()).toBe('/before')
  })
})

describe('a card that came with a link', () => {
  const address = `${TABLE}/r/lift/${A.id}?sort=load`

  it.each([false, true])(
    'closes on the table without leaving the site, linked: %s',
    async (isLinked) => {
      start(address)
      expect(place).toMatchObject({ at: A, isLinked: false })
      if (isLinked)
        await does(() => {
          place.openLinked(HALL)
        })
      await search('W')
      await does(() => {
        place.close()
      })
      expect([currentLocation(), place.at]).toEqual([`${TABLE}?sort=load`, null])
      expect(kept.query).toMatchObject({ search: 'W', sort: { path: 'load' } })
      await goBack()
      expect(path()).toBe('/before')
    },
  )

  it('is what one is that somebody else has opened here', async () => {
    const card = { person: 'other', depth: 1, base: 'table', from: HALL }
    start(address, { state: { card } })
    expect(place.isLinked).toBe(false)
    await does(() => {
      place.close()
    })
    expect(path()).toBe(TABLE)
  })
})

describe('the table beside it', () => {
  it.each([MODULE, TABLE])(
    'keeps its search, order and place through every step, and reads nothing again: %s',
    async (address) => {
      start(address)
      await search('A')
      await does(() => {
        place.open(A)
      })
      await does(() => {
        kept.onQuery({ ...kept.query, search: 'B', sort: { path: 'load', desc: true } })
      })
      await does(() => {
        kept.onPlace({ row: 40, left: 9 })
      })
      queries = new Set([kept.query])
      await does(() => {
        place.openLinked(HALL)
      })
      await does(() => {
        place.follow(B)
      })
      await goBack()
      await goBack()
      expect(currentLocation()).toBe(`${address}?sort=-load`)
      expect(currentState()).toEqual({
        table: { person: 'me', view: 'lift_list', search: 'B', filters: {}, row: 40, left: 9 },
      })
      expect(queries.size).toBe(1)
    },
  )

  it('leaves the card its step when nothing is asked of it any more', async () => {
    start(TABLE)
    await does(() => {
      place.open(A)
    })
    await search('W')
    await search('')
    expect(Object.keys(currentState() as object)).toEqual(['card'])
    await does(() => {
      place.close()
    })
    expect([path(), currentState()]).toEqual([TABLE, null])
    await goBack()
    expect(path()).toBe('/before')
  })

  it('begins anew with a link to it', async () => {
    start(TABLE)
    await search('W')
    await does(() => {
      place.open(A)
    })
    await does(() => {
      navigate(TABLE)
    })
    expect(kept.query.search).toBe('')
    expect(place.at).toBeNull()
  })
})
