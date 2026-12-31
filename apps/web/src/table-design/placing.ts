import type { ApiError } from '../api/contract.ts'
import type { Desk } from './design-desk.ts'
import {
  fieldOf,
  type Change,
  type DesignRun,
  type DesignRunOptions,
  type DesignSeen,
  type Said,
} from './design-state.ts'
import {
  askedPlaces,
  carriedPlaces,
  isNoPlace,
  newPlaces,
  NO_PLACES,
  wrongInPlaces,
  type PlacesNow,
  type TextOf,
} from './places-draft.ts'

// Other places for a link, before they are asked for (decision 0031, 6b-5): the page of any of them is the page of all.
// Asking and saving is the way of every change (design-run.ts).

export type Placed = Extract<Change, { readonly is: 'places' }>
export type PlaceSaid = Extract<Said, { readonly is: 'place' }>

export interface Placing extends Pick<DesignRun, 'writePlaces'> {
  /** What is asked for, or what is wrong with it; null: there is nothing to ask for yet. */
  readonly described: () => Placed | PlaceSaid | null
  /** What they want, of the places as they are by now; null: something of it cannot be done any more, which is said. */
  readonly now: (change: Placed) => Placed | null
  /** Why the server has not taken it, where that is said on the page; null: only the code says it. */
  readonly refused: (error: ApiError) => Said | null
}

const SAME: PlaceSaid = { is: 'place', rule: 'same' }

/** What the places stand in by now; null: their page has not been read. */
export function placesNow({ column, design }: DesignSeen): PlacesNow | null {
  const field = column === null ? null : fieldOf(column.of)
  const items = column?.page?.places?.items
  if (field === null || items === undefined || design === null) return null
  const columns = design.layout.columns.map(({ path }) => path)
  return { field, items, columns, beside: design.places }
}

/** `onGone`: the places are not there any more. `toPage`: back to them. */
export function createPlacing(
  desk: Desk,
  { nameOf }: Pick<DesignRunOptions, 'nameOf'>,
  onGone: () => void,
  toPage: (change: Placed, part: Partial<DesignSeen>) => void,
): Placing {
  const { seen, set } = desk
  const textOf: TextOf = (label) => (label === null ? '' : nameOf({ label, place: '' }))
  const changeNow = (): Placed | null => {
    const { places } = seen()
    const now = placesNow(seen())
    if (places === null || now === null) return null
    return { is: 'places', field: now.field, ...askedPlaces(places.draft, now, textOf) }
  }

  return {
    writePlaces: (change) => {
      const { stage, work, places } = seen()
      const now = placesNow(seen())
      if (stage !== 'places' || work !== null || places === null || now === null) return
      const items = places.items ?? now.items
      set({ places: { items, draft: change(places.draft) }, said: null })
    },
    described: () => {
      const { places } = seen()
      const [now, change] = [placesNow(seen()), changeNow()]
      if (places === null || now === null || change === null) return null
      const wrong = wrongInPlaces(places.draft, now)
      if (wrong !== null) return { is: 'place', ...wrong }
      return isNoPlace(change) ? SAME : change
    },
    now: (change) => {
      const { places } = seen()
      const now = placesNow(seen())
      if (places === null || now === null) {
        onGone()
        return null
      }
      const { draft: carried, lost } = carriedPlaces(
        places.draft,
        places.items ?? now.items,
        now.items,
        textOf,
      )
      // What it was to stand beside may have gone.
      const isThere = (after: string | null): boolean =>
        after === null || now.beside.some((one) => one.after === after)
      const isMoved = carried.added.some(({ after }) => !isThere(after))
      const added = carried.added.map((one) => (isThere(one.after) ? one : { ...one, after: null }))
      const next = { items: now.items, draft: { ...carried, added } }
      set({ places: next })
      const wanted = changeNow()
      const said: Said | null =
        lost.length > 0
          ? { is: 'place_lost', names: lost }
          : isMoved
            ? { is: 'moved' }
            : wanted === null || isNoPlace(wanted)
              ? SAME
              : null
      if (said === null) return wanted
      toPage(change, { places: next, said })
      return null
    },
    refused: (error) => {
      const { places, column } = seen()
      const now = placesNow(seen())
      if (places === null || column === null || now === null) return null
      const { code, takenAt = '' } = error
      if (code === 'column_name_taken') {
        const [part, at, box] = takenAt.split('.')
        const row =
          part === 'names'
            ? changeNow()?.names[Number(at)]?.place
            : part === 'added'
              ? newPlaces(places.draft)[Number(at)]?.id
              : undefined
        return {
          ...{ is: 'place', rule: 'taken', part: box === 'group' ? 'group' : 'label' },
          ...(row === undefined ? {} : { row: String(row) }),
          error,
        }
      }
      if (code !== 'place_in_use' && code !== 'place_not_removable') return null
      // It stays, and its row says why: what is known of it by now is asked for with the page.
      set({
        places: { ...places, draft: { ...places.draft, removed: null } },
        column: { ...column, page: null },
      })
      return { is: 'refused', by: 'asking', error, of: 'places' }
    },
  }
}

export const EMPTY_PLACES = { draft: NO_PLACES, items: null } as const
