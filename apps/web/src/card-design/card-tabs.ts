import { besideIn, newEditing } from './box-draft.ts'
import type { CardDesk } from './card-desk.ts'
import { stillChosen } from './card-draft.ts'
import type { At, CardRun, CardSeen } from './card-state.ts'
import {
  isBareTab,
  isNewTab,
  metBoxes,
  newTabEditing,
  tabEditingOf,
  tabEditingWith,
  withoutTab,
  withTabEdited,
  wrongTab,
} from './tab-draft.ts'

// The page of one tab (decision 0032, 7c, Parça C). It works on the draft itself: what is done to the boxes from there is
// done, and going back takes it back with the rest.

export type CardTabs = Pick<
  CardRun,
  'editTab' | 'newTab' | 'changeTab' | 'addBox' | 'keepTab' | 'removeTab'
>

export function createCardTabs(
  { set, turnTo, toCard, giveUpReading }: CardDesk,
  at: At,
  toBox: (editing: CardSeen['editing'], part?: Partial<CardSeen>) => void,
): CardTabs {
  const toTab = (tab: CardSeen['tab']): void => {
    if (tab === null) return
    // What they see of the card stays what it is.
    giveUpReading()
    turnTo('tab', { tab })
  }
  /** The draft with the tab as the page has it; null: it cannot be so, which is said. */
  const settled = (): (NonNullable<ReturnType<At>> & { readonly key: string }) | null => {
    const now = at('tab')
    if (now === null || now.tab === null) return null
    const wrong = wrongTab(now.design, now.draft, now.tab)
    if (wrong !== null) {
      set({ said: { is: 'wrong', wrong } })
      return null
    }
    const chosen = now.tab.first === null ? now.chosen : []
    return { ...now, chosen, ...withTabEdited(now.design, now.draft, now.tab) }
  }

  return {
    editTab: (key, by) => {
      const now = at('card')
      if (now !== null) toTab(tabEditingOf({ draft: now.draft, chosen: now.chosen }, key, by))
    },
    newTab: () => {
      const now = at('card')
      if (now !== null) toTab(newTabEditing({ draft: now.draft, chosen: now.chosen }))
    },
    changeTab: (part) => {
      const tab = at('tab')?.tab ?? null
      if (tab !== null) set({ tab: tabEditingWith(tab, part), said: null })
    },
    addBox: () => {
      const now = settled()
      if (now === null || now.tab === null) return
      const { draft, chosen, key } = now
      // From here on its boxes are those of the draft.
      const tab = { ...now.tab, key, first: null, isTouched: true }
      toBox(newEditing(draft, key, chosen), { draft, chosen, tab })
    },
    keepTab: () => {
      const now = settled()
      if (now === null) return
      const { design, draft, tab, chosen, key } = now
      // All its boxes were put elsewhere from here: the card says of it that it goes, and there is nothing to choose in.
      const hasGone = tab !== null && !isNewTab(tab) && besideIn(draft, key, null).length === 0
      if (isBareTab(draft, key) && !hasGone) set({ said: { is: 'bare' } })
      else toCard({ draft, chosen: stillChosen(design, draft, chosen) })
    },
    removeTab: () => {
      const now = at('tab')
      const tab = now?.tab ?? null
      if (now === null || tab?.key == null || isNewTab(tab)) return
      const boxes = metBoxes(now.design, now.draft, tab.key)
      if (boxes.length > 0) set({ said: { is: 'met', boxes } })
      else toCard({ draft: withoutTab(now.draft, tab.key) })
    },
  }
}
