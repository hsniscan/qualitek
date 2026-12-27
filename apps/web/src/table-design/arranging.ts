import type { TableDesign } from '../api/views-client.ts'
import type { Desk } from './design-desk.ts'
import { LAYOUT, typedIn, type Change, type DesignRunOptions, type Said } from './design-state.ts'
import {
  draftAfter,
  draftOf,
  isSameDraft,
  withShown,
  type LayoutAct,
  type OwnScreen,
} from './layout-draft.ts'

// The order of the columns for everybody, and which of them start hidden, before it is asked for (decision 0031, 6b-6):
// arranged on a page of its own, or one column hidden from its own page. Asking and saving is the way of every change
// (design-run.ts).

export type Arranged = Extract<Change, { readonly is: 'arrange' }>
export const AS_IT_IS: Said = { is: 'as_it_is' }
const LAST_SHOWN: Said = { is: 'last_shown' }
const NAME_FIRST: Said = { is: 'name_first' }

export interface Arranging {
  /** Opens the page; false: not now. */
  readonly show: () => boolean
  readonly arrange: (act: LayoutAct) => void
  /** To hide the column whose page they are on, or to show it again; null: it cannot be, which is said. */
  readonly turned: () => Arranged | null
  /** What they want, of the table as it is by now; null: there is nothing to ask for, which is said. */
  readonly now: (change: Arranged, design: TableDesign) => Arranged | null
}

/** `onGone`: the column whose page they are on is not in the table any more. `toPage`: back to where it was asked for. */
export function createArranging(
  { seen, set, turnTo }: Desk,
  { columns, arrangement }: Pick<DesignRunOptions, 'columns' | 'arrangement'>,
  onGone: () => void,
  toPage: (change: Arranged, part: { readonly said: Said }) => void,
): Arranging {
  const turnedTo = (path: string, isShown: boolean, { layout }: TableDesign): Arranged | null => {
    const draft = withShown(layout, draftOf(layout), [path], isShown)
    return draft && { is: 'arrange', ...draft }
  }
  const mine = (): OwnScreen => ({ columns: columns(), arrangement: arrangement() })
  return {
    show: () => {
      const { stage, work, design } = seen()
      if (stage !== 'list' || work !== null || design === null || design.isOutdated) return false
      const { layout } = design
      const arranging = { layout, draft: draftOf(layout), isCarried: false }
      turnTo('layout', { arranging, from: LAYOUT, done: null, isUnsettled: false })
      return true
    },
    arrange: (act) => {
      const { stage, work, arranging } = seen()
      if (stage !== 'layout' || work !== null || arranging === null) return
      const { layout, draft } = arranging
      const next = draftAfter(layout, draft, act, mine)
      if (next === null) {
        set({ said: LAST_SHOWN })
        return
      }
      const { opened } = next
      set({
        arranging: { layout, draft: next.draft, isCarried: false },
        said: opened.length === 0 ? null : { is: 'opened', columns: opened },
      })
    },
    turned: () => {
      const { stage, work, column, design } = seen()
      if (stage !== 'column' || work !== null || column === null || design === null) return null
      if (typedIn(seen()) !== '') {
        set({ said: NAME_FIRST })
        return null
      }
      const { place } = column.of
      const change = turnedTo(place, design.layout.hidden.includes(place), design)
      if (change === null) set({ said: LAST_SHOWN })
      return change
    },
    now: (change, design) => {
      const { arranging, column } = seen()
      const path = column?.of.place
      if (path !== undefined && !design.layout.columns.some((one) => one.path === path)) {
        onGone()
        return null
      }
      const wanted =
        path === undefined
          ? { is: 'arrange' as const, ...(arranging?.draft ?? change) }
          : turnedTo(path, !change.hidden.includes(path), design)
      if (wanted !== null && !isSameDraft(wanted, draftOf(design.layout))) return wanted
      toPage(change, { said: wanted === null ? LAST_SHOWN : AS_IT_IS })
      return null
    },
  }
}
