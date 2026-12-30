import { renderToStaticMarkup } from 'react-dom/server'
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
import type { CardEffect } from '../api/card-design-client.ts'
import { translator } from '../messages.ts'
import {
  besideIn,
  canRemove,
  editingOf,
  editingWith,
  newEditing,
  withEdited,
  withOff,
  withoutBox,
  withPut,
  wrongEditing,
  wrongPut,
} from './box-draft.ts'
import { carriedDraft } from './card-carry.ts'
import { boxText, countsText, tabText } from './card-text.ts'
import { CardEffectPage } from './CardEffectPage.tsx'
import { movedBoxes, movedTabs, withTheirMoves, tabsDone, type TabsDone } from './moved-boxes.ts'
import {
  besideAt,
  besideTab,
  isBareTab,
  metBoxes,
  newTabEditing,
  nextBeside,
  tabEditingOf,
  tabEditingWith,
  withoutTab,
  withTabEdited,
  withTabPlaced,
  wrongTab,
} from './tab-draft.ts'
import { withShifted } from './test-card-design.ts'
import {
  boxesIn,
  draftOf,
  fieldsIn,
  isMoved,
  isOpenBox,
  placesIn,
  requestOf,
  shownCard,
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

/** More of them: CARD_ROUNDS=150. */
const ROUNDS = Number(process.env['CARD_ROUNDS'] ?? 15)
/** Half a minute for the usual ones. */
const LONGEST = ROUNDS * 2_000

/** As the page reads it. */
const designOf = (definition: JsonObject): Arrangeable =>
  engineDesign(definition, { by: arranger(definition) }) as unknown as Arrangeable

type By = Parameters<typeof editingOf>[3]
/** Dragged to some place on the card: as from its own page with "Hangi sekmede" and "Sırası", if it has one (D12). */
function withDragged(
  next: Random,
  design: Arrangeable,
  draft: CardDraft,
  key: string,
  by: By,
): CardDraft {
  const { key: tab, boxes } = pick(next, draft.tabs)
  const beside = besideIn(draft, tab, key)
  const at = Math.floor(next() * (beside.length + 1))
  const wrong = wrongPut(design, draft, key, { tab, at })
  const put = withPut(design, draft, key, { tab, at })
  const page = editingOf(design, draft, key, by)
  if (page === null) {
    if (boxes.every((box) => box.key !== key)) expect(put).toBe(draft)
    return put
  }
  const after = beside[at - 1]?.key ?? null
  const edited = editingWith(draft, editingWith(draft, page, { tab }), { after })
  expect(wrong).toEqual(page.tab === tab ? null : wrongEditing(design, draft, edited))
  if (wrong !== null) return draft
  expect(put).toEqual(withEdited(design, draft, edited).draft)
  return put
}

/** Something they do to a box as a whole. `called`: a name nothing has yet. */
function withBoxDone(
  next: Random,
  design: Arrangeable,
  draft: CardDraft,
  called: string,
): CardDraft {
  const { key, isOff, id } = pick(next, boxesIn(draft))
  const way = next()
  if (way < 0.3) return withOff(draft, key, !isOff)
  if (isOpenBox(key))
    return next() < 0.3
      ? withDragged(next, design, draft, key, { name: '', called: '' })
      : withShifted(design, draft, key, next() < 0.5 ? 1 : -1)
  if (way < 0.45 && canRemove(design, draft, key)) return withoutBox(design, draft, key)
  const own = shownCard(design, draft)
    .tabs.flatMap(({ boxes }) => boxes)
    .find((box) => box.key === key)
  const now = boxText(key, own ?? { label: null }, 'tr')
  const told = boxesIn(design).find((box) => box.id === id)
  const was = { name: now, called: told === undefined ? '' : boxText(key, told, 'tr') }
  if (way > 0.8) return withDragged(next, design, draft, key, was)
  const isNew = next() < 0.2
  const page = isNew
    ? newEditing(draft, pick(next, draft.tabs).key, [])
    : editingOf(design, draft, key, was)
  if (page === null) throw new Error('no page')
  let editing = page
  if (isNew || next() < 0.5) editing = editingWith(draft, editing, { name: called })
  if (next() < 0.5) editing = editingWith(draft, editing, { tab: pick(next, draft.tabs).key })
  if (next() < 0.5) {
    const beside = [null, ...besideIn(draft, editing.tab, editing.key).map((one) => one.key)]
    editing = editingWith(draft, editing, { after: pick(next, beside) })
  }
  if (next() < 0.2) editing = editingWith(draft, editing, { isOff: !editing.isOff })
  const isTable = boxesIn(draft)
    .find((box) => box.key === editing.key)
    ?.fields.some((name) => fieldsIn(design).get(name)?.table === true)
  if (isTable !== true && next() < 0.6) {
    const plain = [...fieldsIn(design).values()].filter(({ table }) => table !== true)
    const some = shuffled(next, plain).slice(0, Math.floor(next() * 4))
    const left = editing.fields.filter(() => next() < 0.7)
    const fields = [...new Set([...left, ...some.map(({ name }) => name)])]
    editing = editingWith(draft, editing, { fields })
  }
  return wrongEditing(design, draft, editing) === null
    ? withEdited(design, draft, editing).draft
    : draft
}

/** Dragged to some place, or one up or down: as from its own page with "Sekmenin sırası" (D12). */
function withTabCarried(
  next: Random,
  design: Arrangeable,
  draft: CardDraft,
  key: string,
): CardDraft {
  const keys = draft.tabs.map((tab) => tab.key)
  const own = keys.indexOf(key)
  const others = keys.filter((one) => one !== key)
  const isDragged = next() < 0.5
  const way = next() < 0.5 ? 1 : -1
  /** Among all of them: the first one is never gone past. */
  const to = isDragged ? 1 + Math.floor(next() * others.length) : own + way
  const after = isDragged ? besideAt(draft.tabs, key, to - 1) : nextBeside(draft.tabs, key, way)
  if (to < 1 || to > others.length) {
    expect(after).toBeNull()
    return draft
  }
  if (after === null) throw new Error('no place')
  const put = withTabPlaced(design, draft, key, after)
  expect(put.tabs.map((tab) => tab.key)).toEqual(others.toSpliced(to, 0, key))
  const words = (all: Arrangeable['tabs'], is: string): string =>
    tabText({ label: all.find(({ id }) => id === is)?.label ?? null }, 'tr')
  const now = shownCard(design, draft).tabs.map((tab) => ({ ...tab, id: tab.key }))
  const by = {
    name: words(now as unknown as Arrangeable['tabs'], key),
    called: words(design.tabs, key),
  }
  const page = tabEditingOf({ draft, chosen: [] }, key, by)
  if (page === null) throw new Error('no page')
  expect(withTabEdited(design, draft, tabEditingWith(page, { after })).draft).toEqual(put)
  return put
}

/** Something they do on the page of a tab, and to the boxes from there. `called`: as above. */
function withTabDone(
  next: Random,
  design: Arrangeable,
  start: CardDraft,
  called: string,
): CardDraft {
  const others = besideTab(start, 'general')
  const tab = others.length === 0 || next() < 0.3 ? null : pick(next, others)
  if (tab !== null && next() < 0.3) return withTabCarried(next, design, start, tab.key)
  let draft = start
  if (tab !== null && next() < 0.4) draft = withBoxDone(next, design, draft, `${called} içi`)
  if (tab !== null && next() < 0.3)
    return metBoxes(design, draft, tab.key).length > 0 ? start : withoutTab(draft, tab.key)
  const plain = [...fieldsIn(design).values()].filter(({ table }) => table !== true)
  const some = shuffled(next, plain).slice(0, 1 + Math.floor(next() * 3))
  const from = { draft, chosen: some.map(({ name }) => name) }
  const words = (label: Parameters<typeof tabText>[0]['label']): string => tabText({ label }, 'tr')
  const own = tab && shownCard(design, draft).tabs.find(({ key }) => key === tab.key)
  const told = design.tabs.find(({ id }) => id === tab?.id)
  const by = { name: words(own?.label ?? null), called: words(told?.label ?? null) }
  let editing = tab === null ? newTabEditing(from) : tabEditingOf(from, tab.key, by)
  if (editing === null) throw new Error('no page')
  if (tab === null) editing = tabEditingWith(editing, { first: { name: `${called} başlığı` } })
  if (tab === null || next() < 0.5) editing = tabEditingWith(editing, { name: called })
  if (next() < 0.6)
    editing = tabEditingWith(editing, { after: pick(next, besideTab(draft, editing.key)).key })
  if (wrongTab(design, draft, editing) !== null) return start
  const done = withTabEdited(design, draft, editing)
  return isBareTab(done.draft, done.key) ? start : done.draft
}

/** Some of what the page lets them do, one after the other. */
function arranged(next: Random, design: Arrangeable, called: string): CardDraft {
  let draft = draftOf(design)
  const names = [...fieldsIn(design).keys()]
  for (let i = 0; i < 1 + Math.floor(next() * 5); i += 1) {
    if (next() < 0.5) {
      draft = withBoxDone(next, design, draft, `${called} ad ${String(i)}`)
      continue
    }
    if (next() < 0.4) {
      draft = withTabDone(next, design, draft, `${called} sekme ${String(i)}`)
      continue
    }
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

const isIn = (draft: CardDraft, key: string): boolean =>
  boxesIn(draft).some((box) => box.key === key)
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

// ----------------------------------------------------------------------------- what the summary says of it
/** What stands under each heading of the summary. */
function summaryOf(effect: CardEffect, done: TabsDone): ReadonlyMap<string, readonly string[]> {
  const page = document.createElement('div')
  page.innerHTML = renderToStaticMarkup(
    <CardEffectPage t={translator('tr')} {...{ locale: 'tr' as const, effect, done }} />,
  )
  return new Map(
    [...page.querySelectorAll('section')].map((part) => [
      part.querySelector('h3')?.textContent ?? '',
      [...part.querySelectorAll('p')].map(({ textContent }) => textContent),
    ]),
  )
}
type Lists = CardEffect['tabs'] & {
  readonly [K in keyof CardEffect['boxes'] as `box ${K}`]: CardEffect['boxes'][K]
} & {
  readonly [K in keyof CardEffect['fields'] as `field ${K}`]: CardEffect['fields'][K]
} & Pick<CardEffect, 'withoutColumn'>

const under = (
  parts: ReadonlyMap<string, readonly string[]>,
  titles: readonly string[],
): readonly string[] =>
  [...parts].flatMap(([title, all]) => (titles.some((one) => title.includes(one)) ? all : []))
/** One of the names in a list of them; a name may have a comma in it. */
const isListed = (text: string, name: string): boolean =>
  `, ${text.replaceAll(/[.:]/gu, ',')},`.includes(`, ${name},`)

/** The boxes that go to the first tab with the one they were in, which was removed. */
const goneWith = (id: string, { boxes }: CardEffect, { removed }: TabsDone): readonly string[] =>
  boxes.moved
    .filter(({ from, tab }) => from.id === id && removed.has(id) && tab.id === 'general')
    .map((box) => boxText(box.id, box, 'tr'))

/** Whether each thing the engine says of a change is said to whoever reads the summary; every kind of it is here. */
const SAID: {
  readonly [K in keyof Lists]: (
    one: Lists[K][number],
    parts: ReadonlyMap<string, readonly string[]>,
    effect: CardEffect,
    done: TabsDone,
  ) => boolean
} = {
  added: (tab, parts, { tabs }, { beside }) => {
    const after = beside[tabs.added.findIndex(({ id }) => id === tab.id)]
    if (after === undefined) return false
    return under(parts, ['Yeni sekme']).some((text) =>
      text.startsWith(`${tabText(tab, 'tr')}, ${tabText(after, 'tr')} sekmesinin yanında.`),
    )
  },
  // Each in one of the two ways: they have removed it, and its boxes with it, or it goes because it is empty.
  removed: (tab, parts, effect, done) => {
    const own = goneWith(tab.id, effect, done).join(', ')
    const isTheirs = done.removed.has(tab.id)
    const isRemoved = under(parts, ['Kaldırılan sekme']).includes(
      `${tabText(tab, 'tr')}.${own === '' ? '' : ` Başlıkları Genel sekmesine geçer: ${own}.`}`,
    )
    const isEmpty = under(parts, ['Kalkanlar']).some(
      (text) =>
        text.startsWith('Boş kaldığı için kalkan sekme') && isListed(text, tabText(tab, 'tr')),
    )
    return isRemoved === isTheirs && isEmpty === !isTheirs
  },
  renamed: (tab, parts) =>
    under(parts, ['Adı değişenler']).includes(
      `“${tabText({ label: tab.was }, 'tr')}” sekmesinin yeni adı: “${tabText(tab, 'tr')}”.`,
    ),
  moved: (tab, parts) =>
    under(parts, ['Yeri değişen sekmeler']).includes(
      `“${tabText(tab, 'tr')}” sekmesi ${tabText(tab.after ?? { label: null }, 'tr')} sekmesinin yanına geçer.`,
    ),
  'box added': (box, parts) =>
    under(parts, ['Yeni sekme', 'Yeni başlık']).some((text) =>
      text.startsWith(boxText(box.id, box, 'tr')),
    ),
  'box removed': (box, parts) =>
    under(parts, ['Kaldırılan başlık', 'Kalkanlar']).some((text) =>
      isListed(text, boxText(box.id, box, 'tr')),
    ),
  'box renamed': (box, parts) =>
    under(parts, ['Adı değişenler']).some((text) =>
      text.endsWith(
        `${box.was === null && box.id !== 'parents' ? 'ad verilir' : 'başlığının yeni adı'}: “${boxText(box.id, box, 'tr')}”.`,
      ),
    ),
  // Once: with the tab that was removed, or on its own.
  'box moved': (box, parts, effect, done) => {
    const name = boxText(box.id, box, 'tr')
    const isOwn = under(parts, ['Yeri değişen başlıklar']).some(
      (text) =>
        text.startsWith(`“${name}” başlığı ${tabText(box.tab, 'tr')} `) &&
        text.includes(box.from.id === box.tab.id ? 'yer değiştirir' : 'geçer') &&
        text.includes(box.after === null ? 'en üstte' : boxText(box.after.id, box.after, 'tr')),
    )
    if (!goneWith(box.from.id, effect, done).includes(name) || box.tab.id !== 'general')
      return isOwn
    // Another one may be called the same: a table is called after its field.
    const isAlone =
      effect.boxes.moved.filter((one) => boxText(one.id, one, 'tr') === name).length < 2
    return (
      !(isOwn && isAlone) && under(parts, ['Kaldırılan sekme']).some((text) => isListed(text, name))
    )
  },
  'box closed': (box, parts) =>
    under(parts, ['Herkes için kapatılan']).some(
      (text) =>
        text.startsWith(`${boxText(box.id, box, 'tr')}. Başlık da altındakiler de kimsenin`) &&
        text.includes('sonradan gelen alanlar da') === (box.id === 'rest'),
    ),
  'box opened': (box, parts) =>
    under(parts, ['Herkes için açılan']).some((text) =>
      text.startsWith(`${boxText(box.id, box, 'tr')}. Görme yetkisi`),
    ),
  'field moved': ({ label, from, to }, parts) => {
    const name = label['tr'] ?? ''
    const isAway = to.off === true && from.off !== true && from.id !== to.id
    const isBack = from.off === true && to.off !== true && from.id !== to.id
    const isIn = (...titles: readonly string[]): boolean =>
      under(parts, titles).some((text) => isListed(text, name))
    return (
      isIn('Yeri değişen alanlar', 'Yeni başlık', 'Yeni sekme') &&
      (!isAway || isIn('Kapalı başlığa geçen')) &&
      (!isBack || isIn('Kapalı başlıktan çıkan'))
    )
  },
  'field hidden': ({ label }, parts) =>
    under(parts, ['Kartta gizlenen']).some((text) => isListed(text, label['tr'] ?? '')),
  'field shown': ({ label, to }, parts) =>
    under(parts, [to.off === true ? 'Kapalı başlığa geçen' : 'yeniden görünen']).some((text) =>
      isListed(text, label['tr'] ?? ''),
    ),
  withoutColumn: ({ label }, parts) =>
    under(parts, ['']).some(
      (text) => text.startsWith('Hiçbir tabloda') && isListed(text, label['tr'] ?? ''),
    ),
}
const listsOf = ({ tabs, boxes, fields, withoutColumn }: CardEffect): Lists =>
  ({
    ...tabs,
    ...Object.fromEntries(Object.entries(boxes).map(([key, all]) => [`box ${key}`, all])),
    ...Object.fromEntries(Object.entries(fields).map(([key, all]) => [`field ${key}`, all])),
    withoutColumn,
  }) as Lists

describe('the summary of drafts at random (D8)', () => {
  it(
    'says everything the engine says of them',
    () => {
      const next = random(913)
      const newId = newIds()
      const count = new Map<string, number>()
      const goes = { removed: 0, empty: 0 }
      for (let round = 0; round < ROUNDS * 4; round += 1) {
        let definition = projectAt(next)
        for (const called of ['ilk', 'sonra']) {
          const at = `round ${String(round)}, ${called}`
          const by = arranger(definition)
          const design = designOf(definition)
          const draft = arranged(next, design, called)
          const plan = planOf(definition, { type: 'asset', ...requestOf(draft) }, by, newId)
          if (!plan.ok) continue
          definition = plan.definition
          const effect = { ...plan.effect, endsInstallUndo: false } as unknown as CardEffect
          const done = tabsDone(design, draft, effect)
          const parts = summaryOf(effect, done)
          for (const { id } of effect.tabs.removed)
            goes[done.removed.has(id) ? 'removed' : 'empty'] += 1
          for (const [kind, all] of Object.entries(listsOf(effect))) {
            const isSaid = SAID[kind as keyof Lists] as
              | ((
                  one: unknown,
                  parts: ReadonlyMap<string, readonly string[]>,
                  ...of: readonly [CardEffect, TabsDone]
                ) => boolean)
              | undefined
            expect(isSaid, `${at}: ${kind} has no words`).not.toBeUndefined()
            for (const one of all as readonly unknown[]) {
              const what = `${at}: ${kind} ${JSON.stringify(one)} in ${JSON.stringify([...parts])}`
              expect(isSaid?.(one, parts, effect, done), what).toBe(true)
            }
            count.set(kind, (count.get(kind) ?? 0) + all.length)
          }
          expect(countsText(effect, 'tr'), at).not.toBe('')
        }
      }
      // Each of them has come, so each was asked about.
      for (const kind of Object.keys(SAID)) expect(count.get(kind), kind).toBeGreaterThan(0)
      for (const n of Object.values(goes)) expect(n).toBeGreaterThan(0)
    },
    LONGEST * 2,
  )
})

/** The boxes that move, in the words of the page: each has another id once it is saved. */
const movesIn = ({ boxes }: CardEffect): readonly string[] =>
  boxes.moved.map((box) =>
    JSON.stringify([
      ...[boxText(box.id, box, 'tr'), box.off === true, tabText(box.tab, 'tr')],
      ...[tabText(box.from, 'tr'), box.after && boxText(box.after.id, box.after, 'tr')],
    ]),
  )
/** The same for the tabs. */
const tabMovesIn = ({ tabs }: CardEffect): readonly string[] =>
  tabs.moved.map((tab) =>
    JSON.stringify([tabText(tab, 'tr'), tabText(tab.after ?? { label: null }, 'tr')]),
  )
/** As the server has it: it does not know what they took hold of. */
const withoutMarks = (draft: CardDraft): CardDraft => ({
  ...draft,
  tabs: draft.tabs.map((tab) => ({
    ...{ ...tab, isTaken: false },
    boxes: tab.boxes.map((box) => ({ ...box, isTaken: false })),
  })),
})

describe('the boxes that move in the summary (D8)', () => {
  it.each(['who sees all of it', 'to whom some of it is closed'])(
    'are as many as the engine says, and the same where nobody took hold of any: for one %s',
    (whom) => {
      const next = random(whom === 'who sees all of it' ? 914 : 915)
      const newId = newIds()
      const count = { moved: 0, others: 0, single: 0 }
      for (let round = 0; round < ROUNDS * 2; round += 1) {
        const project = projectAt(next)
        let definition = whom === 'who sees all of it' ? closing(project, {}) : project
        for (const called of ['ilk', 'sonra']) {
          const at = `round ${String(round)}, ${called}`
          const by = arranger(definition)
          const design = designOf(definition)
          const start = draftOf(design)
          const one = pick(next, boxesIn(start)).key
          const isOne = next() < 0.4
          let draft = isOne ? start : arranged(next, design, called)
          for (let i = 0; i < (isOne ? 1 : 3); i += 1) {
            const key = isOne ? one : pick(next, boxesIn(draft)).key
            const up = next() < 0.7 ? -1 : 1
            draft = withShifted(design, draft, key, up)
          }
          const plan = planOf(definition, { type: 'asset', ...requestOf(draft) }, by, newId)
          if (!plan.ok) continue
          definition = plan.definition
          const effect = { ...plan.effect, endsInstallUndo: false } as unknown as CardEffect
          expect(movesIn(withTheirMoves(design, withoutMarks(draft), effect)), at).toEqual(
            movesIn(effect),
          )
          expect(movedBoxes(design, draft).size, at).toBe(effect.boxes.moved.length)
          const mine = withTheirMoves(design, draft, effect)
          // Nothing else of the summary is another one, but for the tabs that move.
          const others = ({ tabs, boxes, ...more }: CardEffect): unknown => ({
            ...more,
            ...{ tabs: { ...tabs, moved: [] }, boxes: { ...boxes, moved: [] } },
          })
          expect(others(mine), at).toEqual(others(effect))
          const isOther = movesIn(mine).join() !== movesIn(effect).join()
          count.moved += effect.boxes.moved.length
          if (isOther) count.others += 1
          if (!isOne) continue
          count.single += 1
          expect(
            mine.boxes.moved.map(({ id }) => id),
            at,
          ).toEqual([one])
        }
      }
      expect(count.moved).toBeGreaterThan(ROUNDS)
      expect(count.others).toBeGreaterThan(0)
      expect(count.single).toBeGreaterThan(0)
    },
    LONGEST * 2,
  )
})

describe('the tabs that move in the summary (D8)', () => {
  it(
    'are as many as the engine says, the same where nobody took hold of any, and the one they moved',
    () => {
      const next = random(917)
      const newId = newIds()
      const count = { moved: 0, others: 0, single: 0 }
      for (let round = 0; round < ROUNDS * 2; round += 1) {
        let definition = projectAt(next)
        for (const called of ['ilk', 'sonra', 'üçüncü']) {
          const at = `round ${String(round)}, ${called}`
          const by = arranger(definition)
          const design = designOf(definition)
          const start = draftOf(design)
          const isOne = next() < 0.4 && start.tabs.length > 2
          let draft = isOne ? start : arranged(next, design, called)
          const one = pick(next, start.tabs.slice(1).length > 0 ? start.tabs.slice(1) : start.tabs)
          for (let i = 0; i < (isOne ? 1 : 2); i += 1) {
            const { key } = isOne ? one : pick(next, draft.tabs)
            const beside = pick(
              next,
              besideTab(draft, key).length > 0 ? besideTab(draft, key) : draft.tabs,
            )
            draft = withTabPlaced(design, draft, key, beside.key)
          }
          const plan = planOf(definition, { type: 'asset', ...requestOf(draft) }, by, newId)
          if (!plan.ok) continue
          definition = plan.definition
          const effect = { ...plan.effect, endsInstallUndo: false } as unknown as CardEffect
          expect(tabMovesIn(withTheirMoves(design, withoutMarks(draft), effect)), at).toEqual(
            tabMovesIn(effect),
          )
          expect(movedTabs(design, draft).length, at).toBe(effect.tabs.moved.length)
          const mine = withTheirMoves(design, draft, effect)
          count.moved += effect.tabs.moved.length
          if (tabMovesIn(mine).join() !== tabMovesIn(effect).join()) count.others += 1
          if (!isOne) continue
          count.single += 1
          expect(
            mine.tabs.moved.map(({ id }) => id),
            at,
          ).toEqual([one.key])
        }
      }
      for (const n of Object.values(count)) expect(n).toBeGreaterThan(0)
    },
    LONGEST * 2,
  )
})

describe('drafts at random', () => {
  it(
    'remove a tab: its boxes stand where the engine puts them, at the end of the first one',
    () => {
      const next = random(918)
      const newId = newIds()
      const count = { removed: 0, untold: 0, closed: 0 }
      for (let round = 0; round < ROUNDS * 2; round += 1) {
        let definition = projectAt(next)
        for (const called of ['ilk', 'sonra']) {
          const at = `round ${String(round)}, ${called}`
          const design = designOf(definition)
          const before = arranged(next, design, called)
          const others = besideTab(before, 'general')
          if (others.length === 0) continue
          const { key } = pick(next, others)
          if (metBoxes(design, before, key).length > 0) continue
          const names = (draft: CardDraft, n: number): readonly (readonly string[])[] =>
            (draft.tabs[n]?.boxes ?? []).map(({ fields }) => fields).filter((all) => all.length > 0)
          const going = names(
            before,
            before.tabs.findIndex((tab) => tab.key === key),
          )
          const draft = withoutTab(before, key)
          expectEachOnce(design, draft, at)
          const by = arranger(definition)
          const all = draftOf(designOf(closing(definition, {})))
          const plan = planOf(definition, { type: 'asset', ...requestOf(draft) }, by, newId)
          if (!plan.ok) continue
          definition = plan.definition
          const after = draftOf(designOf(definition))
          expect(shape(after), at).toEqual(shape(draft))
          if (going.length === 0) continue
          expect(names(after, 0).slice(-going.length), at).toEqual(going)
          // What nobody told them of in it is there as well, for those who see it.
          const whole = draftOf(designOf(closing(definition, {})))
          expect([...placesIn(whole).keys()].toSorted(), at).toEqual(
            [...placesIn(all).keys()].toSorted(),
          )
          count.removed += 1
          count.closed += draft.tabs[0]?.boxes.some(({ isOff }) => isOff) === true ? 1 : 0
          count.untold += placesIn(whole).size > placesIn(after).size ? 1 : 0
        }
      }
      for (const n of Object.values(count)) expect(n).toBeGreaterThan(0)
    },
    LONGEST,
  )

  it(
    'are what the engine plans, and no name is lost or stands twice',
    () => {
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
    },
    LONGEST,
  )

  it(
    'go over to the card somebody else has arranged: what they left alone is as that one has it',
    () => {
      const next = random(912)
      const newId = newIds()
      const count = { carried: 0, lost: 0, gone: 0 }
      for (let round = 0; round < ROUNDS * 2; round += 1) {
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
        const { draft: carried, lost, lostBoxes, lostTabs } = carriedDraft(was, now, draft)
        expectEachOnce(now, carried, at)
        const [before, mine, them, is] = [draftOf(was), draft, draftOf(now), carried].map(placesIn)
        const put = placesIn(theirs.ok ? other : draftOf(was))
        const isRemoved = (key: string | null | undefined): boolean =>
          key != null && isIn(draftOf(was), key) && !isIn(draft, key)
        if (!before || !mine || !them || !is) throw new Error('no places')
        for (const [name, place] of is) {
          const isLost = lost.some((field) => field.name === name)
          const isTouched = mine.has(name) && mine.get(name) !== before.get(name)
          // It went with its box, out of which somebody else had taken it.
          const old = before.get(name)
          const isWithBox = isRemoved(old) && isOpenBox(mine.get(name) ?? '')
          if (isWithBox && put.get(name) !== old && !isRemoved(put.get(name))) {
            expect(place, `${at}, ${name}`).toBe(them.get(name))
            continue
          }
          // It went with its box, and has come into that since.
          const isInRemoved = !boxesIn(draft).some(({ key }) => key === before.get(name))
          if (isInRemoved && !isTouched) continue
          if (isLost)
            expect([isTouched || before.has(name), place], `${at}, ${name}`).toEqual([
              true,
              them.get(name),
            ])
          else if (!isTouched && !boxesIn(draft).some(({ fields }) => fields.includes(name)))
            expect(place, `${at}, ${name}`).toBe(them.get(name))
          else if (mine.get(name) === null && isTouched) expect(place, `${at}, ${name}`).toBeNull()
        }
        count.lost += lost.length + lostBoxes.length + lostTabs.length
        count.gone += [...before.keys()].filter((name) => !is.has(name)).length
        const plan = planOf(definition, { type: 'asset', ...requestOf(carried) }, by, newId)
        if (isMoved(now, carried)) {
          if (!plan.ok) throw new Error(`${at}: ${JSON.stringify(plan)}`)
          count.carried += 1
        } else expect(plan, at).toMatchObject({ problems: [{ at: '$', rule: 'same' }] })
      }
      expect(count.carried).toBeGreaterThan(ROUNDS)
      expect(count.lost).toBeGreaterThan(0)
      expect(count.gone).toBeGreaterThan(0)
    },
    LONGEST,
  )

  it(
    'remove a box, and leave what somebody else has taken out of it meanwhile where that one has it',
    () => {
      const next = random(916)
      const newId = newIds()
      const count = { hidden: 0, moved: 0, left: 0 }
      for (let round = 0; round < ROUNDS * 2; round += 1) {
        let definition = projectAt(next)
        // the first one on a card that nobody has arranged, the second on that
        for (const called of ['ilk', 'sonra']) {
          const at = `round ${String(round)}, ${called}`
          const by = arranger(definition)
          const was = designOf(definition)
          const start = draftOf(was)
          const removable = boxesIn(start).filter(({ key }) => canRemove(was, start, key))
          if (removable.length === 0) continue
          const { key, fields } = pick(next, removable)
          const some = shuffled(next, fields).slice(0, 1 + Math.floor(next() * fields.length))
          const targets = targetsOf(was, start, some)
            .flatMap(({ boxes }) => boxes)
            .filter((box) => box.key !== key)
          const isHidden = next() < 0.5
          const other = isHidden
            ? withHidden(was, start, some)
            : withMoved(was, start, some, pick(next, targets).key)
          const theirs = planOf(definition, { type: 'asset', ...requestOf(other) }, by, newId)
          if (!theirs.ok) throw new Error(`${at}: ${JSON.stringify(theirs)}`)
          ;({ definition } = theirs)
          const now = designOf(definition)
          const { draft, lost } = carriedDraft(was, now, withoutBox(was, start, key))
          expectEachOnce(now, draft, at)
          expect(lost, at).toEqual([])
          const [them, is] = [placesIn(draftOf(now)), placesIn(draft)]
          for (const name of some) expect(is.get(name), `${at}, ${name}`).toBe(them.get(name))
          const left = fields.filter((name) => !some.includes(name))
          for (const name of left)
            expect(isOpenBox(is.get(name) ?? ''), `${at}, ${name}`).toBe(true)
          count[isHidden ? 'hidden' : 'moved'] += 1
          count.left += left.length
        }
      }
      for (const n of Object.values(count)) expect(n).toBeGreaterThan(0)
    },
    LONGEST,
  )
})
