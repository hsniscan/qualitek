import { fewestMoved } from '@qualitek/engine/arrange'
import type { CardEffect } from '../api/card-design-client.ts'
import {
  boxesIn,
  draftOf,
  keptOf,
  shownCard,
  type Arrangeable,
  type CardDraft,
} from './card-draft.ts'

// Which boxes somebody has put elsewhere (decision 0032, 7c, Parça B). Of two neighbours that changed places either may be
// the one: it is the one they took hold of, which the draft remembers (`isTaken`) and a request does not say.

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

/**
 * The summary of what was asked for, in which the boxes that move are those they took hold of: the server knows only that
 * two have changed places. There are as many in every tab, or else it is left as the server has it.
 */
export function withTheirMoves(
  design: Arrangeable,
  draft: CardDraft,
  effect: CardEffect,
): CardEffect {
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
