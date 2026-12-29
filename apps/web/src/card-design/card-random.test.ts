import { describe, expect, it } from 'vitest'
import type { JsonObject } from '@qualitek/engine/records'
import {
  arranger,
  closing,
  designOf as engineDesign,
  newIds,
  planOf,
  sound,
} from '../../../../libs/engine/tests/cards/arrange-card-fixture.ts'
import {
  definitionWith,
  fieldsOf,
  inRole,
  pick,
  shuffled,
  writtenAt,
} from '../../../../libs/engine/tests/cards/random-cards.ts'
import { random, type Random } from '../../../../libs/engine/tests/db/random-world.ts'
import { carriedDraft } from './card-carry.ts'
import {
  boxesIn,
  draftOf,
  fieldsIn,
  isMoved,
  isOpenBox,
  placesIn,
  requestOf,
  targetsOf,
  withHidden,
  withMoved,
  withNew,
  wrongIn,
  type Arrangeable,
  type CardDraft,
} from './card-draft.ts'

// Drafts drawn at random, over the engine that plans what they ask for: no name is lost or stands twice, and what is asked
// for is what comes of it.

/** More of them: CARD_ROUNDS=150, with --testTimeout=170000. */
const ROUNDS = Number(process.env['CARD_ROUNDS'] ?? 15)

/** As the page reads it. */
const designOf = (definition: JsonObject): Arrangeable =>
  engineDesign(definition, { by: arranger(definition) }) as unknown as Arrangeable

/** Some of what the page lets them do, one after the other. */
function arranged(next: Random, design: Arrangeable, called: string): CardDraft {
  let draft = draftOf(design)
  const names = [...fieldsIn(design).keys()]
  for (let i = 0; i < 1 + Math.floor(next() * 5); i += 1) {
    const some = shuffled(next, names).slice(0, 1 + Math.floor(next() * 4))
    const way = next()
    if (way < 0.15) {
      // all that is in a box: it goes
      const { fields } = pick(next, boxesIn(draft))
      draft = withMoved(design, draft, fields, 'rest')
    } else if (way < 0.3) draft = withHidden(design, draft, some)
    else if (way < 0.6) {
      const boxes = targetsOf(design, draft, some).flatMap((tab) => tab.boxes)
      draft = withMoved(design, draft, some, pick(next, boxes).key)
    } else {
      const name = `${called} ${String(i)}`
      const isNewTab = way < 0.75
      const naming = {
        ...{ tab: isNewTab ? null : pick(next, draft.tabs).key, tabName: isNewTab ? name : '' },
        boxName: name,
      }
      const table = some.every((one) => fieldsIn(design).get(one)?.table === true)
      if (table || wrongIn(design, draft, some, naming) !== null) continue
      draft = withNew(design, draft, some, naming)
    }
  }
  return draft
}

const expectEachOnce = (design: Arrangeable, draft: CardDraft, at: string): void => {
  const all = [...boxesIn(draft).flatMap(({ fields }) => fields), ...draft.hidden]
  expect(all.toSorted(), at).toEqual([...fieldsIn(design).keys()].toSorted())
}
/** What stands where, but for the ids and for what goes. */
const shape = ({ tabs, hidden }: CardDraft): unknown => [
  tabs
    .map(({ boxes }) =>
      boxes
        .filter(({ key, fields }) => isOpenBox(key) || fields.length > 0)
        .map(({ key, fields, isOff }) => [isOpenBox(key) ? fields.toSorted() : fields, isOff]),
    )
    .filter((boxes) => boxes.length > 0),
  hidden.toSorted(),
]

/** A project, and somebody in it to whom some of it is closed. */
function projectAt(next: Random): JsonObject {
  const fields = fieldsOf(next)
  const { table, ...views } = writtenAt(next, fields)
  const columns = ['asset_no', ...table.filter((path) => !path.includes('['))]
  const definition = sound(definitionWith(fields, { ...views, table: columns }))
  return closing(definition, inRole(fields.filter(() => next() < 0.25)))
}

describe('drafts at random', () => {
  it('are what the engine plans, and no name is lost or stands twice', () => {
    const next = random(911)
    const newId = newIds()
    const count = { saved: 0, same: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      let definition = projectAt(next)
      // the first one on a card that nobody has arranged, the second on that
      for (const called of ['ilk', 'sonra']) {
        const at = `round ${String(round)}, ${called}`
        const by = arranger(definition)
        const design = designOf(definition)
        const draft = arranged(next, design, called)
        expectEachOnce(design, draft, at)
        const plan = planOf(definition, { type: 'asset', ...requestOf(draft) }, by, newId)
        if (!isMoved(design, draft)) {
          expect(plan, at).toMatchObject({ problems: [{ at: '$', rule: 'same' }] })
          count.same += 1
          continue
        }
        if (!plan.ok) throw new Error(`${at}: ${JSON.stringify(plan)}`)
        count.saved += 1
        definition = plan.definition
        const after = designOf(definition)
        expect(shape(draftOf(after)), at).toEqual(shape(draft))

        // the answer was lost: on the card as it is by now there is nothing left to do
        const again = carriedDraft(design, after, draft)
        expect(again.lost, at).toEqual([])
        expect(isMoved(after, again.draft), at).toBe(false)
      }
    }
    expect(count.saved).toBeGreaterThan(ROUNDS)
  }, 30_000)

  it('go over to the card somebody else has arranged: what they left alone is as that one has it', () => {
    const next = random(912)
    const newId = newIds()
    const count = { carried: 0, lost: 0, gone: 0 }
    for (let round = 0; round < ROUNDS; round += 1) {
      const at = `round ${String(round)}`
      let definition = projectAt(next)
      const was = designOf(definition)
      const draft = arranged(next, was, 'benim')
      const other = arranged(next, was, next() < 0.3 ? 'benim' : 'onun')
      const theirs = planOf(
        definition,
        { type: 'asset', ...requestOf(other) },
        arranger(definition),
        newId,
      )
      if (theirs.ok) ({ definition } = theirs)
      // and some more was closed to them, or less
      if (next() < 0.4) definition = closing(definition, { asset: ['f1', 'f4'] })
      const by = arranger(definition)
      const now = designOf(definition)
      const { draft: carried, lost } = carriedDraft(was, now, draft)
      expectEachOnce(now, carried, at)
      const [before, mine, them, is] = [draftOf(was), draft, draftOf(now), carried].map(placesIn)
      if (!before || !mine || !them || !is) throw new Error('no places')
      for (const [name, place] of is) {
        const isLost = lost.some((field) => field.name === name)
        const isTouched = mine.has(name) && mine.get(name) !== before.get(name)
        if (isLost)
          expect([isTouched || before.has(name), place], `${at}, ${name}`).toEqual([
            true,
            them.get(name),
          ])
        else if (!isTouched && !boxesIn(draft).some(({ fields }) => fields.includes(name)))
          expect(place, `${at}, ${name}`).toBe(them.get(name))
        else if (mine.get(name) === null && isTouched) expect(place, `${at}, ${name}`).toBeNull()
      }
      count.lost += lost.length
      count.gone += [...before.keys()].filter((name) => !is.has(name)).length
      const plan = planOf(definition, { type: 'asset', ...requestOf(carried) }, by, newId)
      if (isMoved(now, carried)) {
        if (!plan.ok) throw new Error(`${at}: ${JSON.stringify(plan)}`)
        count.carried += 1
      } else expect(plan, at).toMatchObject({ problems: [{ at: '$', rule: 'same' }] })
    }
    expect(count.carried).toBeGreaterThan(ROUNDS * 0.5)
    expect(count.lost).toBeGreaterThan(0)
    expect(count.gone).toBeGreaterThan(0)
  }, 30_000)
})
