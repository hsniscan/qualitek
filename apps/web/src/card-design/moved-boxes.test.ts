import { describe, expect, it } from 'vitest'
import type { CardEffect } from '../api/card-design-client.ts'
import { named } from '../test/fixtures.ts'
import {
  editingOf,
  editingWith,
  withEdited,
  withName,
  withoutBox,
  withPlaced,
  withShifted,
} from './box-draft.ts'
import { boxesIn, draftOf, isMoved, requestOf, type CardDraft } from './card-draft.ts'
import { isElsewhere, movedAmong, movedBoxes, withTheirMoves } from './moved-boxes.ts'
import { DESIGN, EFFECT, nth } from './test-card-design.ts'

// Of two boxes that changed places, the one that somebody took hold of (decision 0032, D8).

const [PLACE, MAKING, DOORS] = [nth('box', 1), nth('box', 2), nth('box', 3)]
const CHECKS = nth('tab', 1)
const START = draftOf(DESIGN)
const up = (draft: CardDraft, key: string): CardDraft => withShifted(DESIGN, draft, key, -1)
const down = (draft: CardDraft, key: string): CardDraft => withShifted(DESIGN, draft, key, 1)
const taken = (draft: CardDraft): readonly string[] =>
  boxesIn(draft).flatMap(({ key, isTaken }) => (isTaken === true ? [key] : []))
const moved = (draft: CardDraft): readonly string[] => [...movedBoxes(DESIGN, draft)]

describe('what they took hold of', () => {
  it.each([PLACE, MAKING, DOORS, 'rest', 'custom'])('%s: is what moved, up or down', (key) => {
    for (const next of [up(START, key), down(START, key)])
      if (isMoved(DESIGN, next)) expect(moved(next)).toEqual([key])
    expect(moved(withPlaced(DESIGN, START, key, CHECKS, null))).toEqual([key])
  })
  it('is let go of once it is back: that is no change, and the next one is what they moved', () => {
    const back = down(up(START, 'rest'), 'rest')
    expect([taken(back), isMoved(DESIGN, back)]).toEqual([[], false])
    expect(moved(up(back, 'custom'))).toEqual(['custom'])
    // The other one went past it: it is back all the same.
    expect(taken(up(up(START, 'rest'), DOORS))).toEqual([])
    const away = withPlaced(DESIGN, START, MAKING, CHECKS, null)
    expect(taken(withPlaced(DESIGN, away, MAKING, 'general', PLACE))).toEqual([])
  })
  it('is not another one that is only given a name', () => {
    for (const [mine, other, next] of [
      ...[
        [MAKING, PLACE, up(START, MAKING)] as const,
        [PLACE, MAKING, down(START, PLACE)] as const,
      ],
    ]) {
      const page = editingOf(DESIGN, next, other, { name: 'Adı', called: 'Adı' })
      if (page === null) throw new Error('no page')
      const named = editingWith(next, page, { name: 'Yeni ad' })
      expect(moved(withEdited(DESIGN, next, named).draft)).toEqual([mine])
    }
  })
  it('is in no request, and is no change by itself', () => {
    const next = up(START, 'rest')
    expect(JSON.stringify(requestOf(next))).not.toContain('isTaken')
    expect(isMoved({ ...DESIGN, tabs: DESIGN.tabs }, { ...next, tabs: START.tabs })).toBe(false)
  })
  it('is worked out of nothing but keys: the order of tabs as well', () => {
    expect(movedAmong(['a', 'b', 'gone'], ['b', 'new', 'a'], ['b'])).toEqual(['b'])
    expect(movedAmong(['a', 'b'], ['b', 'a'], ['a'])).toEqual(['a'])
    expect(isElsewhere(['a', 'gone', 'b'], ['new', 'a', 'b'], 'b')).toBe(false)
    expect(isElsewhere(['a', 'b'], ['b', 'a'], 'b')).toBe(true)
  })
})

describe('the summary', () => {
  const general = { id: 'general', label: null }
  const at = (key: string, label: string | null): CardEffect['boxes']['added'][number] => ({
    ...{ id: key, label: label === null ? null : named(label), tab: general },
  })
  const says = (...all: CardEffect['boxes']['moved']): CardEffect => ({
    ...EFFECT,
    boxes: { ...EFFECT.boxes, moved: all },
  })
  /** As the server has it: the one below has gone down. */
  const DOWN = says({ ...at('box_a', 'Alan doors'), from: general, after: at('rest', null) })

  it('says the one they moved, and what stands over it, by the name it has by then', () => {
    const next = withTheirMoves(DESIGN, up(withName(START, MAKING, 'İmalat'), 'rest'), DOWN)
    expect(next.boxes.moved).toEqual([
      {
        ...{ ...at('rest', null), from: general },
        after: { id: MAKING, label: { name: 'İmalat' }, tab: general },
      },
    ])
    const first = withTheirMoves(DESIGN, up(START, MAKING), DOWN)
    expect(first.boxes.moved).toMatchObject([{ id: MAKING, after: null }])
  })
  it('is left as the server has it where that counts otherwise', () => {
    const next = withoutBox(DESIGN, START, MAKING)
    expect(withTheirMoves(DESIGN, next, DOWN)).toBe(DOWN)
    const none = says()
    expect(withTheirMoves(DESIGN, up(START, 'rest'), none)).toBe(none)
  })
})
