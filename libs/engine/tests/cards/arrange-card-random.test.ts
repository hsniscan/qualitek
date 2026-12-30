// Cards arranged at random by somebody who does not see all of them (decision 0032, 7c: D5, D11): what they ask for is
// there, everything is on the card once, and what they do not see stands for others where it stood.
import { expect, it } from 'vitest'
import type { CardLayout, JsonObject } from '@qualitek/definition'
import { applyPatch } from '@qualitek/definition'
import type { CardDesign, DesignBox } from '../../src/index.ts'
import { random } from '../db/random-world.ts'
import type { Random } from '../db/random-world.ts'
import {
  arranger,
  closing,
  designOf,
  draftOf,
  layoutIn,
  namesIn,
  newIds,
  planned,
  planOf,
  sound,
} from './arrange-card-fixture.ts'
import type { DraftCard } from './arrange-card-fixture.ts'
import { arrange, readyOf } from './layout-fixture.ts'
import { definitionWith, fieldsOf, inRole, writtenAt } from './random-cards.ts'
import type { Field, Written } from './random-cards.ts'
import { doSome } from './random-drafts.ts'

const ROUNDS = Number(process.env['CARD_ROUNDS'] ?? 40)

/** Definitions the validator of today takes: a table has a column, and none both whole and by its places. */
const definitionOf = (fields: readonly Field[], { table, ...views }: Written): JsonObject => {
  const columns = ['asset_no', ...table.filter((path) => !path.includes('['))]
  return sound(definitionWith(fields, { ...views, table: columns }))
}

/** With names in it that are nothing today, and without some of its tables: those came later. */
function aged(next: Random, { tabs, hidden }: CardLayout, called: string): CardLayout {
  let n = 0
  const gone = (): readonly string[] => {
    n += 1
    return next() < 0.3 ? [`${called}_${String(n)}${next() < 0.4 ? '.part' : ''}`] : []
  }
  const isTable = (fields: readonly string[]): boolean => /^(?:group:|f\d$)/u.test(fields.join())
  const aging = tabs.map((tab) => ({
    ...tab,
    boxes: tab.boxes
      .filter(({ id, fields }) => !id.startsWith('box_') || !isTable(fields) || next() < 0.9)
      .map((box) => {
        const isPlain = !box.fields.some((name) => /^(?:group:|\w+\.\w+$)/u.test(name))
        const at = Math.floor(next() * (box.fields.length + 1))
        return isPlain && box.fields.length > 1
          ? { ...box, fields: box.fields.toSpliced(at, 0, ...gone()) }
          : box
      }),
  }))
  return {
    tabs: aging.filter(({ id, boxes }) => id === 'general' || boxes.length > 0),
    hidden: [...hidden, ...gone()],
  }
}

const isOpen = (id: string | null): boolean => id === 'rest' || id === 'custom'
type Shape = readonly (readonly [fields: readonly string[], isOff: boolean])[]
/** What a design or a request says of names, but for the order where the table has its own, and for what is empty. */
const shapeOf = (tabs: DraftCard['tabs']): readonly Shape[] =>
  tabs
    .map(({ boxes }) =>
      boxes.flatMap(({ id, fields, off }): Shape => {
        if (fields.length === 0 && !isOpen(id)) return []
        return [[isOpen(id) ? fields.toSorted() : fields, off === true]]
      }),
    )
    .filter((boxes) => boxes.length > 0)

interface Place {
  readonly tab: string
  readonly box: string
  readonly isOff: boolean
}
/** Where each name of the design stands; null: hidden. */
const placesIn = ({ tabs, hidden }: CardDesign): ReadonlyMap<string, Place | null> =>
  new Map([
    ...hidden.map(({ name }) => [name, null] as const),
    ...tabs.flatMap((tab) =>
      tab.boxes.flatMap(({ id, off, fields }: DesignBox) =>
        fields.map(({ name }) => [name, { tab: tab.id, box: id, isOff: off === true }] as const),
      ),
    ),
  ])

/** As it is with the ids that were made now out of the way. */
const settled = (value: unknown): unknown =>
  JSON.parse(JSON.stringify(value).replaceAll(/(?:box|tab)_f\d[0-9a-f]{10}/gu, 'made'))

it('at random, what somebody does not see stays where it was, and nothing says that it is there', () => {
  const next = random(737)
  const naming = random(739)
  const newId = newIds()
  const count = { saved: 0, same: 0, untold: 0, homeless: 0, gone: 0, later: 0, called: 0 }
  for (let round = 0; round < ROUNDS; round += 1) {
    const at = `round ${String(round)}`
    const fields = fieldsOf(next)
    const written = writtenAt(next, fields)
    const plain = definitionOf(fields, written)
    // arranged twice by somebody who sees it all, and a while ago
    let layout = readyOf(plain)
    for (let i = 0; i < 2; i += 1) {
      const definition = arrange(plain, layout)
      const design = designOf(definition)
      const draft = draftOf(design)
      doSome(next, draft, design, `time ${String(i)}`)
      const plan = planOf(definition, draft, undefined, newId)
      if (plan.ok) layout = aged(next, layoutIn(plan.definition), `gone${String(i)}`)
    }

    const closed = fields.filter(() => next() < 0.35)
    const definition = closing(arrange(plain, layout), inRole(closed))
    const by = arranger(definition)
    const design = designOf(definition, { by })
    const draft = draftOf(design)
    doSome(next, draft, design)
    // the only box of a tab is given a name now and then: the tab may have none of its own
    for (const { id, boxes } of draft.tabs) {
      const [box, ...others] = boxes
      if (id === 'general' || box === undefined || others.length > 0) continue
      if (box.id !== null && !isOpen(box.id) && naming() < 0.5) box.label = `alone ${box.id}`
    }
    const plan = planOf(definition, draft, by, newId)

    // the answer is the one of a definition that never had what is closed to them
    const open = fields.filter((field) => !closed.includes(field))
    const bare = { ...written, header: null, sections: null }
    const without = closing(arrange(definitionOf(open, bare), layout), {})
    expect(design, at).toEqual(designOf(without, { by: arranger(without) }))
    const other = planOf(without, draft, arranger(without), newId)
    expect(settled(plan.ok ? plan.effect : plan), at).toEqual(
      settled(other.ok ? other.effect : other),
    )
    if (!plan.ok) {
      expect(plan, at).toMatchObject({ problems: [{ at: '$', rule: 'same' }] })
      count.same += 1
      continue
    }
    count.saved += 1

    // it is what was asked for
    const after = designOf(plan.definition, { by: arranger(plan.definition) })
    expect(shapeOf(draftOf(after).tabs), at).toEqual(shapeOf(draft.tabs))
    expect(after.hidden.map(({ name }) => name).toSorted(), at).toEqual(draft.hidden.toSorted())
    // a tab is called what it was, whatever its boxes are called now, unless it was given a name
    const isThere = (one: DraftCard['tabs'][number]): boolean => shapeOf([one]).length > 0
    const tabsAfter = draftOf(after).tabs.flatMap((one, i) => (isThere(one) ? [after.tabs[i]] : []))
    for (const [i, { id, label }] of draft.tabs.filter(isThere).entries()) {
      if (id === null || label !== undefined) continue
      count.called += 1
      const own = design.tabs.find((one) => one.id === id)
      expect(tabsAfter[i]?.label, `${at}, ${id}`).toEqual(own?.label)
    }
    // every name is written once, and it can be taken back
    const now = layoutIn(plan.definition)
    const names = [
      ...now.hidden,
      ...now.tabs.flatMap(({ boxes }) => boxes.flatMap((b) => b.fields)),
    ]
    expect(new Set(names).size, at).toBe(names.length)
    const back = applyPatch(plan.definition, plan.inverse)
    expect(back.ok && back.definition, at).toEqual(definition)

    // for somebody who sees it all, everything is there still, and what was not told where it was
    const [was, is] = [designOf(definition), designOf(plan.definition)].map(placesIn)
    if (was === undefined || is === undefined) throw new Error('no places')
    expect([...is.keys()].toSorted(), at).toEqual([...was.keys()].toSorted())
    const told = placesIn(design)
    const asked = new Map(
      draft.tabs.flatMap((tab) =>
        tab.boxes.flatMap(({ id, off, fields: inside }) =>
          id !== null && (inside.length > 0 || isOpen(id))
            ? [[id, { tab: tab.id, isOff: off === true }] as const]
            : [],
        ),
      ),
    )
    const toldBoxes = new Set(design.tabs.flatMap(({ boxes }) => boxes.map(({ id }) => id)))
    const tabsNow = new Set(
      [...is.values()].flatMap((place) => (place === null ? [] : [place.tab])),
    )
    const isAdded = (name: string): boolean =>
      fields.some((one) => one.name === name && one.set['custom'] === true) ||
      ['extra', 'bonus'].includes(name)
    for (const [name, place] of was) {
      if (told.has(name)) continue
      count.untold += 1
      const found = is.get(name)
      const where = `${at}, ${name}`
      if (place === null || found == null) {
        expect(found, where).toBe(place)
        continue
      }
      const isWritten = layout.tabs.some(({ boxes }) =>
        boxes.some((one) => one.fields.includes(name)),
      )
      if (!isWritten && !isOpen(place.box)) {
        // a table that came later: until now it had no box but a number
        expect(found.isOff, where).toBe(place.isOff)
        expect(found.tab, where).toBe('general')
        count.later += 1
        continue
      }
      const box = asked.get(place.box)
      if (!toldBoxes.has(place.box)) {
        expect(found, where).toEqual({
          ...place,
          tab: tabsNow.has(place.tab) ? place.tab : 'general',
        })
      } else if (box === undefined) {
        expect(found.box, where).toBe(isAdded(name) ? 'custom' : 'rest')
        count.homeless += 1
      } else {
        expect(found.box, where).toBe(place.box)
        expect(found.isOff, where).toBe(box.isOff)
        if (box.tab !== null) expect(found.tab, where).toBe(box.tab)
      }
    }
    // in the order they had among themselves
    for (const { id, fields: before } of layout.tabs.flatMap(({ boxes }) => boxes)) {
      const later = now.tabs.flatMap(({ boxes }) => boxes).find((one) => one.id === id)?.fields
      if (later === undefined || isOpen(id)) continue
      const untold = before.filter((name) => !told.has(name))
      expect(
        later.filter((name) => untold.includes(name)),
        `${at}, ${id}`,
      ).toEqual(untold)
      count.gone += untold.filter((name) => name.startsWith('gone')).length
    }
    for (const name of layout.hidden) if (!told.has(name)) expect(now.hidden, at).toContain(name)
  }
  expect(count.saved).toBeGreaterThan(ROUNDS * 0.7)
  expect(count.untold).toBeGreaterThan(ROUNDS * 1.5)
  expect(count.homeless).toBeGreaterThan(ROUNDS * 0.05)
  expect(count.later).toBeGreaterThan(ROUNDS * 0.05)
  expect(count.gone).toBeGreaterThan(ROUNDS * 0.2)
  expect(count.called).toBeGreaterThan(ROUNDS)
})

it('at random, the first arrangement is as if the ready card had been written before', () => {
  const next = random(738)
  let saved = 0
  for (let round = 0; round < ROUNDS / 2; round += 1) {
    const at = `round ${String(round)}`
    const fields = fieldsOf(next)
    const closed = inRole(fields.filter(() => next() < 0.35))
    const plain = closing(definitionOf(fields, writtenAt(next, fields)), closed)
    const written = arrange(plain, readyOf(plain))
    const [design, same] = [plain, written].map((one) => designOf(one, { by: arranger(one) }))
    if (design === undefined || same === undefined) throw new Error('no design')
    const draft = draftOf(design)
    // the ids are other ones: those of what is told alone, and those of all there is
    const ids = new Map(
      design.tabs.flatMap((tab, i) => [
        [tab.id, same.tabs[i]?.id ?? ''] as const,
        ...tab.boxes.map((box, j) => [box.id, same.tabs[i]?.boxes[j]?.id ?? ''] as const),
      ]),
    )
    doSome(next, draft, design)
    const idOf = (id: string | null): string | null => (id === null ? null : (ids.get(id) ?? ''))
    const translated = {
      ...draft,
      tabs: draft.tabs.map((tab) => ({
        ...{ ...tab, id: idOf(tab.id) },
        boxes: tab.boxes.map((box) => ({ ...box, id: idOf(box.id) })),
      })),
    }
    const plan = planOf(plain, draft, arranger(plain))
    if (!plan.ok) {
      expect(planOf(written, translated, arranger(written)), at).toEqual(plan)
      continue
    }
    saved += 1
    const other = planned(written, translated, arranger(written))
    const [now, then] = [layoutIn(plan.definition), layoutIn(other.definition)]
    expect(namesIn(now), at).toEqual(namesIn(then))
    expect(now.hidden, at).toEqual(then.hidden)
    const labels = ({ tabs }: CardLayout): unknown =>
      tabs.map(({ label, boxes }) => [label, boxes.map((box) => [box.label, box.off])])
    expect(labels(now), at).toEqual(labels(then))
  }
  expect(saved).toBeGreaterThan(ROUNDS * 0.3)
})
