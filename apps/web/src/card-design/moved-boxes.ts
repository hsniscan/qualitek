import { fewestMoved } from '@qualitek/engine/arrange'
import type { CardEffect } from '../api/card-design-client.ts'
import {
  boxesIn,
  draftOf,
  keptOf,
  shownCard,
  type Arrangeable,
  type CardDraft,
  type DraftTab,
} from './card-draft.ts'

// Which boxes and tabs somebody has put elsewhere (decision 0032, 7c, Parça B and C). Of two neighbours that changed places
// either may be the one: it is the one they took hold of, which the draft remembers (`isTaken`) and a request does not say.

/** What changed places among the keys that are in both orders: as few as it can be, those of `taken` first. */
export const movedAmong = (
  was: readonly string[],
  now: readonly string[],
  taken: readonly string[],
): readonly string[] =>
  fewestMoved(
    was.filter((key) => now.includes(key)),
    now.filter((key) => was.includes(key)),
    taken,
  )

/** Whether it stands behind others than it did, of those that are in both orders. */
export function isElsewhere(was: readonly string[], now: readonly string[], key: string): boolean {
  const before = (one: readonly string[], other: readonly string[]): string =>
    JSON.stringify(
      one
        .slice(0, one.indexOf(key))
        .filter((each) => other.includes(each))
        .toSorted(),
    )
  return before(was, now) !== before(now, was)
}

/** The draft in which this box was taken hold of. What is back where the design has it was not. */
export const withTaken = (design: Arrangeable, draft: CardDraft, key: string): CardDraft => ({
  ...draft,
  tabs: draft.tabs.map((tab) => ({
    ...tab,
    boxes: tab.boxes.map((box) => {
      const wasTaken = box.isTaken === true
      const was = design.tabs.find(({ boxes }) => boxes.some(({ id }) => id === box.key))
      const isTaken =
        (wasTaken || box.key === key) &&
        was !== undefined &&
        (was.id !== tab.key ||
          isElsewhere(
            was.boxes.map(({ id }) => id),
            tab.boxes.map((one) => one.key),
            box.key,
          ))
      return isTaken === wasTaken ? box : { ...box, isTaken }
    }),
  })),
})

/** The same for a tab. */
export const withTabTaken = (design: Arrangeable, draft: CardDraft, key: string): CardDraft => {
  const was = design.tabs.map(({ id }) => id)
  const now = draft.tabs.map((tab) => tab.key)
  return {
    ...draft,
    tabs: draft.tabs.map((tab) => {
      const wasTaken = tab.isTaken === true
      const isTaken =
        (wasTaken || tab.key === key) && was.includes(tab.key) && isElsewhere(was, now, tab.key)
      return isTaken === wasTaken ? tab : { ...tab, isTaken }
    }),
  }
}
/** The tabs they have put elsewhere, in the order they stand in now. */
export const movedTabs = (design: Arrangeable, draft: CardDraft): readonly DraftTab[] => {
  const tabs = keptOf(draft)
  const taken = tabs.flatMap(({ key, isTaken }) => (isTaken === true ? [key] : []))
  const [was, now] = [design.tabs.map(({ id }) => id), tabs.map(({ key }) => key)]
  const moved = movedAmong(was, now, taken)
  return tabs.filter(({ key }) => moved.includes(key))
}

/** Those they have put into another tab, or elsewhere in their own. */
export function movedBoxes(design: Arrangeable, draft: CardDraft): ReadonlySet<string> {
  const start = draftOf(design)
  const taken = boxesIn(draft).flatMap(({ key, isTaken }) => (isTaken === true ? [key] : []))
  return new Set(
    keptOf(draft).flatMap((tab) => {
      const old = start.tabs.find(({ key }) => key === tab.key)?.boxes.map(({ key }) => key) ?? []
      const all = tab.boxes.filter(({ id }) => id !== null).map(({ key }) => key)
      return [...all.filter((key) => !old.includes(key)), ...movedAmong(old, all, taken)]
    }),
  )
}

type Told = CardEffect['tabs']['moved'][number]
type Shown = ReturnType<typeof shownCard>['tabs'][number]

/** What a tab is called by then. It may be called after its box, which was given another name: that the server says. */
const calledBy =
  (design: Arrangeable, renamed: CardEffect['tabs']['renamed']) =>
  ({ key, label }: Shown): Omit<Told, 'after'> => {
    const was = design.tabs.find(({ id }) => id === key)?.label ?? null
    const isIt = (one: { readonly was: unknown }): boolean =>
      was !== null && JSON.stringify(one.was) === JSON.stringify(was)
    return { id: key, label: renamed.find(isIt)?.label ?? label }
  }

/** What the summary says of tabs and the server does not know. */
export interface TabsDone {
  /** They removed these; any other that goes is one nothing is left in. By the id it has in the design. */
  readonly removed: ReadonlySet<string>
  /** What each of the new ones stands to the right of, in the order they stand in. */
  readonly beside: readonly Pick<Told, 'label'>[]
}
export function tabsDone(design: Arrangeable, draft: CardDraft, { tabs }: CardEffect): TabsDone {
  const named = calledBy(design, tabs.renamed)
  const shown = shownCard(design, { ...draft, tabs: keptOf(draft) }).tabs
  return {
    // One that is empty is still in the draft: it goes when that is saved.
    removed: new Set(
      design.tabs.flatMap(({ id }) => (draft.tabs.some(({ key }) => key === id) ? [] : [id])),
    ),
    beside: shown.flatMap((tab, at) => {
      const left = shown[at - 1]
      return tab.isNew && left !== undefined ? [named(left)] : []
    }),
  }
}

/** The tabs that move, as withTheirMoves has it. */
function tabMoves(design: Arrangeable, draft: CardDraft, { tabs }: CardEffect): Told[] {
  const moved = movedTabs(design, draft).map(({ key }) => key)
  if (moved.length !== tabs.moved.length) return tabs.moved
  const shown = shownCard(design, { ...draft, tabs: keptOf(draft) }).tabs
  const named = calledBy(design, tabs.renamed)
  return shown.flatMap((tab, at) => {
    const left = shown[at - 1]
    if (!moved.includes(tab.key)) return []
    return [{ ...named(tab), after: left === undefined ? null : named(left) }]
  })
}

/**
 * The summary of what was asked for, in which the boxes and tabs that move are those they took hold of: the server knows
 * only that two have changed places. There are as many of them, or else it is left as the server has it.
 */
export function withTheirMoves(
  design: Arrangeable,
  draft: CardDraft,
  told: CardEffect,
): CardEffect {
  if (told.tabs.moved.length === 0) return withTheirBoxes(design, draft, told)
  const tabs = { ...told.tabs, moved: tabMoves(design, draft, told) }
  return withTheirBoxes(design, draft, { ...told, tabs })
}
function withTheirBoxes(design: Arrangeable, draft: CardDraft, effect: CardEffect): CardEffect {
  const moved = movedBoxes(design, draft)
  const { tabs } = shownCard(design, { ...draft, tabs: keptOf(draft) })
  const theirs = tabs.flatMap(({ boxes }) =>
    boxes.flatMap((box, at) => (moved.has(box.key) ? [{ box, over: boxes[at - 1] }] : [])),
  )
  const told = effect.boxes.moved
  if (theirs.length !== told.length) return effect
  return {
    ...effect,
    boxes: {
      ...effect.boxes,
      moved: told.map((one, n) => {
        const { box, over } = theirs[n] ?? {}
        const from = design.tabs.find(({ boxes }) => boxes.some(({ id }) => id === box?.key))
        if (box === undefined || from === undefined) return one
        const named = ({ key, label, isOff }: typeof box): (typeof told)[number]['after'] => ({
          // What the tab is called by then the server says: it may be called after its box.
          ...{ id: key, label, tab: one.tab },
          ...(isOff ? { off: true as const } : {}),
        })
        return {
          ...{ ...one, ...named(box) },
          from: { id: from.id, label: from.label },
          after: over === undefined ? null : named(over),
        }
      }),
    },
  }
}
