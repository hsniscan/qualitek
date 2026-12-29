import type { DesignBox, DesignField, DesignTab } from '../api/card-design-client.ts'
import { looks } from '../table-design/option-draft.ts'
import { lastPlace, withName, withOff, withoutBox, withPlaced } from './box-draft.ts'
import {
  boxesIn,
  draftOf,
  fieldsIn,
  GENERAL,
  isOpenBox,
  isTable,
  keptOf,
  namesOf,
  orderIn,
  placesIn,
  REST,
  withBox,
  withHidden,
  withMoved,
  withTab,
  type Arrangeable,
  type CardDraft,
  type DraftBox,
  type DraftTab,
} from './card-draft.ts'
import { movedBoxes, movedTabs } from './moved-boxes.ts'
import { withoutTab, withTabName, withTabPlaced } from './tab-draft.ts'

// What somebody has arranged, on the card as it is by now (decision 0032, 7c). Only what they have moved is moved there
// too: everything else stands where everybody has it by now, what has come as well as what somebody else has moved. A box
// is carried over in the same way: what they call it, whether it is closed, and where they have put it; so is a tab.

export interface LostBox {
  readonly key: string
  readonly label: DesignField['label'] | null
  /** A new one that went into one of its name, which is closed where this was not, or the other way round. */
  readonly isMet?: true
}
export type LostTab = Pick<LostBox, 'key' | 'label'>
export interface Lost {
  /** What they had moved to where nothing can be moved any more: it stands where everybody has it. */
  readonly lost: readonly DesignField[]
  /** What they had changed as a whole and is gone, or cannot be called so any more. */
  readonly lostBoxes: readonly LostBox[]
  /** The same for tabs. */
  readonly lostTabs: readonly LostTab[]
}
export interface Carried extends Lost {
  readonly draft: CardDraft
}

/**
 * A number in turn, of a card nobody had arranged yet: the first arrangement gives everything another id, and until then
 * the same number may be of another box, once there is one more or less.
 */
const isNumber = (id: string): boolean => /_0{9}[0-9a-f]{3}$/u.test(id)

type Told = readonly { readonly id: string; readonly label: DesignField['label'] | null }[]
const isCalledSame = (was: Told, one: string, now: Told, other: string): boolean => {
  const names = namesOf(was, { id: one, name: null })
  return namesOf(now, { id: other, name: null }).some((name) => names.includes(name))
}

type Holder = Pick<DesignBox, 'fields'> | undefined
const shares = (one: Holder, other: Holder): boolean =>
  one?.fields.some(({ name }) => other?.fields.some((field) => field.name === name)) === true

/** The same tab by its id, or else by its name: of two that are called so, the one that holds some of the same. */
function tabNow(was: Arrangeable, now: Arrangeable, id: string): DesignTab | undefined {
  const own = isNumber(id) ? undefined : now.tabs.find((tab) => tab.id === id)
  if (own !== undefined) return own
  const before = was.tabs.find((tab) => tab.id === id)
  const same = now.tabs.filter((tab) => isCalledSame(was.tabs, id, now.tabs, tab.id))
  const isIt = ({ boxes }: DesignTab): boolean =>
    boxes.some((box) => before?.boxes.some((other) => shares(box, other)))
  return same.find(isIt) ?? same[0]
}
/** The same box by its id, or else by its name and tab. */
function boxNow(was: Arrangeable, now: Arrangeable, id: string): DesignBox | undefined {
  const all = boxesIn(now)
  const own = isNumber(id) ? undefined : all.find((box) => box.id === id)
  if (own !== undefined) return own
  const inTab = was.tabs.find(({ boxes }) => boxes.some((box) => box.id === id))
  const ownTab = inTab && tabNow(was, now, inTab.id)
  const before = inTab?.boxes.find((box) => box.id === id)
  const isIt = (box: DesignBox): boolean => shares(box, before)
  // The boxes of a tab that was removed are in the first one.
  const tab = ownTab ?? { boxes: now.tabs[0]?.boxes.filter(isIt) ?? [] }
  const isSame = (box: DesignBox): boolean =>
    before?.label == null
      ? box.label === null && !isOpenBox(box.id) && isIt(box)
      : isCalledSame(boxesIn(was), id, all, box.id)
  const same = tab.boxes.filter(isSame)
  return same.find(isIt) ?? same[0]
}

/** What they have put into the box, or moved to the end of it: that comes behind all they have left alone. */
function putInto(was: Arrangeable, { key, fields }: DraftBox): readonly string[] {
  const own =
    boxesIn(was)
      .find(({ id }) => id === key)
      ?.fields.map(({ name }) => name) ?? []
  if (isOpenBox(key)) return fields.filter((name) => !own.includes(name))
  let last = -1
  const first = fields.findIndex((name) => {
    const at = own.indexOf(name)
    if (at <= last) return true
    last = at
    return false
  })
  return first === -1 ? [] : fields.slice(first)
}

/** They were put there already: by somebody else, or by a request whose answer was lost. */
const isAtEnd = (now: Arrangeable, key: string, names: readonly string[]): boolean => {
  const fields = boxesIn(now).find(({ id }) => id === key)?.fields ?? []
  const last = fields.slice(-names.length)
  return last.length === names.length && last.every(({ name }, at) => name === names[at])
}

/** It is as they want it: the answer to what they asked for was lost, or somebody else has done the same. */
function isThereAlready(now: Arrangeable, draft: CardDraft): boolean {
  const [mine, theirs] = [keptOf(draft), keptOf(draftOf(now))]
  const shape = (tabs: readonly DraftTab[], hidden: readonly string[]): string =>
    JSON.stringify([
      tabs.map(({ boxes }) =>
        boxes.map((box) => [isOpenBox(box.key) ? box.key : null, box.isOff, orderIn(box)]),
      ),
      hidden.toSorted(),
    ])
  if (shape(mine, draft.hidden) !== shape(theirs, draftOf(now).hidden)) return false
  const isCalled = (told: Told, one: DraftBox | DraftTab, other?: DraftBox | DraftTab): boolean => {
    if (one.name === null) return true
    const names = Object.values(told.find(({ id }) => id === other?.key)?.label ?? {})
    return names.length > 0 && names.every((name) => name === one.name)
  }
  return mine.every((tab, n) => {
    const same = theirs[n]
    return (
      isCalled(now.tabs, tab, same) &&
      tab.boxes.every((box, m) => isCalled(boxesIn(now), box, same?.boxes[m]))
    )
  })
}

/** The key of the tab each name is in. */
const tabsIn = ({ tabs }: CardDraft): ReadonlyMap<string, string> =>
  new Map(
    tabs.flatMap(({ key, boxes }) =>
      boxes.flatMap(({ fields }) => fields.map((name) => [name, key] as const)),
    ),
  )

/**
 * The card as it is by now with what they have done to its tabs, but for where these stand: removed, or called otherwise.
 * First of all: what was in a tab that goes is in the first one by then, and its name is free.
 */
function withTheirTabs(
  was: Arrangeable,
  now: Arrangeable,
  draft: CardDraft,
): { readonly draft: CardDraft; readonly lostTabs: readonly LostTab[] } {
  let next = draftOf(now)
  const lostTabs: LostTab[] = []
  const [mine, theirs] = [tabsIn(draft), tabsIn(next)]
  for (const { id, label, boxes } of was.tabs) {
    if (draft.tabs.some(({ key }) => key === id)) continue
    const same = tabNow(was, now, id)
    // With all that has come into it since.
    if (same !== undefined) next = withoutTab(next, same.id)
    // It is gone, or it is called something else and is still there: nobody can tell.
    const isStill = boxes
      .flatMap(({ fields }) => fields)
      .some(({ name }) => mine.get(name) === GENERAL && (theirs.get(name) ?? GENERAL) !== GENERAL)
    if (same === undefined && isNumber(id) && isStill) lostTabs.push({ key: id, label })
  }

  for (const { key, id, name } of keptOf(draft)) {
    if (id === null || name === null) continue
    const same = tabNow(was, now, id)
    const label = was.tabs.find((tab) => tab.id === id)?.label ?? null
    if (same === undefined) lostTabs.push({ key, label })
    else if (!Object.values(same.label ?? {}).every((one) => one === name))
      next = withTabName(next, same.id, name)
  }
  // Another one has been given the same name meanwhile: it keeps the one everybody knows, which one more may have wanted.
  const isMet = ({ key, id, name }: DraftTab): boolean =>
    id !== null &&
    name !== null &&
    next.tabs.some((one) => one.key !== key && namesOf(now.tabs, one).includes(looks(name)))
  for (let met = next.tabs.find(isMet); met !== undefined; met = next.tabs.find(isMet)) {
    const { key } = met
    next = withTabName(next, key, null)
    lostTabs.push({ key, label: now.tabs.find(({ id }) => id === key)?.label ?? null })
  }
  return { draft: next, lostTabs }
}

export function carriedDraft(was: Arrangeable, now: Arrangeable, draft: CardDraft): Carried {
  if (isThereAlready(now, draft))
    return { draft: draftOf(now), lost: [], lostBoxes: [], lostTabs: [] }
  const told = fieldsIn(now)
  const start = draftOf(was)
  const [before, places] = [placesIn(start), placesIn(draftOf(now))]
  const moved = movedBoxes(was, draft)
  const tabs = withTheirTabs(was, now, draft)
  let next = tabs.draft
  const lost: DesignField[] = []
  const lostBoxes: LostBox[] = []

  /** The new tab is there by now, also when somebody else has made one of the same name; one that is gone is not. */
  const tabOf = ({ key, id, name }: DraftTab): string => {
    if (id !== null) return tabNow(was, now, id)?.id ?? GENERAL
    const [called = ''] = namesOf([], { id, name })
    const same = next.tabs.find((tab) => namesOf(now.tabs, tab).includes(called))
    if (same !== undefined) return same.key
    next = withTab(next, { key, id, name, boxes: [] })
    return key
  }
  /** What each of theirs is by now. */
  const homes = new Map<string, string>()
  /** Behind the nearest of what it stands behind here that is there as well. */
  const place = (key: string, tab: DraftTab, box: DraftBox): void => {
    const home = tabOf(tab)
    const there = next.tabs.find((one) => one.key === home)?.boxes.map((one) => one.key) ?? []
    const lefts = tab.boxes.slice(0, tab.boxes.indexOf(box)).toReversed()
    const left = lefts.map((one) => homes.get(one.key) ?? '').find((one) => there.includes(one))
    const isSameTab = tab.id === null ? home === tab.key : tabNow(was, now, tab.id) !== undefined
    // New ones come once every other is in its place.
    const isFirst = lefts.every(({ id }) => id === null) && isSameTab
    next = withPlaced(now, next, key, home, left ?? (isFirst ? null : lastPlace(next, home, key)))
  }
  /** Null: there is no such box any more, or none that takes a field. */
  const boxOf = (tab: DraftTab, box: DraftBox): string | null => {
    if (box.id !== null) {
      const same = boxNow(was, now, box.id)
      return same === undefined || same.fields.some(({ table }) => table === true) ? null : same.id
    }
    const key = tabOf(tab)
    const [called = ''] = namesOf([], box)
    const same = next.tabs
      .find((one) => one.key === key)
      ?.boxes.find((one) => namesOf(boxesIn(now), one).includes(called))
    if (same !== undefined) return isTable(now, same) ? null : same.key
    next = withBox(next, key, { ...box, fields: [] })
    place(box.key, tab, box)
    return box.key
  }
  /** What they have done to the box as a whole. */
  const carryBox = (tab: DraftTab, box: DraftBox): void => {
    const own = boxesIn(start).find(({ key }) => key === box.key)
    if (box.id === null || own === undefined) return
    const same = boxNow(was, now, box.id)
    if (same !== undefined) homes.set(box.key, same.id)
    // Nothing is left in it: it goes, whatever it is called.
    if (box.fields.length === 0 && !isOpenBox(box.key)) return
    const isSwitched = box.isOff !== own.isOff
    const isChanged = isSwitched || box.name !== null
    // It went with its tab: they never touched it by itself, and somebody else may have put it elsewhere by now.
    const oldTab = was.tabs.find(({ boxes }) => boxes.some(({ id }) => id === box.id))?.id
    const isWithTab = tab.key === GENERAL && !draft.tabs.some(({ key }) => key === oldTab)
    if (!isChanged && (!moved.has(box.key) || (isWithTab && same === undefined))) return
    if (same === undefined) {
      const label = boxesIn(was).find(({ id }) => id === box.id)?.label ?? null
      lostBoxes.push({ key: box.key, label })
      return
    }
    if (isSwitched) next = withOff(next, same.id, box.isOff)
    const isInFirst = next.tabs[0]?.boxes.some(({ key }) => key === same.id) === true
    if (moved.has(box.key) && (!isWithTab || isInFirst)) place(same.id, tab, box)
    const isCalledSo = Object.values(same.label ?? {}).every((name) => name === box.name)
    if (box.name !== null && (same.label === null || !isCalledSo))
      next = withName(next, same.id, box.name)
  }

  // First: a new one may be called what one is called that they have removed.
  const mine = placesIn(draft)
  /** What went with its box, and somebody else has put elsewhere by now: they never touched it by itself. */
  const elsewhere = new Set<string>()
  for (const { id, label, fields } of boxesIn(was)) {
    if (boxesIn(draft).some(({ key }) => key === id)) continue
    const same = boxNow(was, now, id)
    if (same !== undefined) next = withoutBox(now, next, same.id)
    const others = fields
      .map(({ name }) => name)
      .filter((name) => isOpenBox(mine.get(name) ?? ''))
      .filter((name) => same === undefined || places.get(name) !== same.id)
    for (const name of others) elsewhere.add(name)
    // It is gone, or it is called something else and is still there: nobody can tell.
    if (same === undefined && others.some((name) => !isOpenBox(places.get(name) ?? REST)))
      lostBoxes.push({ key: id, label })
  }

  // Then all that was there, and what it is called: a new one may be called what one of these was called before.
  const all = draft.tabs.flatMap((tab) => tab.boxes.map((box) => ({ tab, box })))
  for (const { tab, box } of all) carryBox(tab, box)
  // Something beside it has been given the same name meanwhile: it keeps the one everybody knows.
  for (const { key: tab, boxes } of next.tabs)
    for (const { key, id, name } of boxes) {
      if (id === null || name === null) continue
      const others = boxesIn({ tabs: next.tabs.filter((one) => one.key === tab) })
      const isTaken = others.some(
        (one) => one.key !== key && namesOf(boxesIn(now), one).includes(looks(name)),
      )
      if (!isTaken) continue
      next = withName(next, key, null)
      lostBoxes.push({ key, label: boxesIn(now).find((one) => one.id === key)?.label ?? null })
    }

  for (const { tab, box } of all) {
    const names = putInto(was, box).filter((name) => told.has(name) && !elsewhere.has(name))
    // One they have made and not filled yet is kept for them.
    if (names.length === 0 && (box.id !== null || box.fields.length > 0)) continue
    const key = boxOf(tab, box)
    if (key !== null) homes.set(box.key, key)
    const into = boxesIn(next).find((one) => one.key === key)
    if (box.id === null && names.length > 0 && into !== undefined && into.isOff !== box.isOff)
      lostBoxes.push({ key: box.key, label: { name: box.name ?? '' }, isMet: true })
    // Somebody else has put it there as well: then it stands where they have it.
    const isThere = (name: string): boolean =>
      places.get(name) === key && before.get(name) !== box.key
    if (key === null) lost.push(...names.flatMap((name) => told.get(name) ?? []))
    else if (!isAtEnd(now, key, names)) {
      // One by one: they go in the order they have here, and not in that of the card.
      for (const name of names) if (!isThere(name)) next = withMoved(now, next, [name], key)
    }
  }
  const hidden = draft.hidden.filter((name) => before.get(name) !== null)
  for (const name of hidden) next = withHidden(now, next, [name])

  // At last where the tabs stand: a new one, and one they have put elsewhere, to the right of what it stands beside here.
  const put = new Set(movedTabs(was, draft).map(({ key }) => key))
  const lostTabs = [...tabs.lostTabs]
  let left = GENERAL
  for (const { key: own, id, name } of draft.tabs) {
    const key = id === null ? own : tabNow(was, now, id)?.id
    const label = was.tabs.find((tab) => tab.id === id)?.label ?? null
    if (key === undefined && put.has(own) && !lostTabs.some((one) => one.key === own))
      lostTabs.push({ key: own, label })
    // A new one may have gone into one of its name.
    const called = namesOf([], { id, name })
    const at = next.tabs.find(
      (tab) =>
        tab.key === key ||
        (id === null && namesOf(now.tabs, tab).some((one) => called.includes(one))),
    )?.key
    if (at === undefined) continue
    if ((id === null && at === own) || put.has(own)) next = withTabPlaced(now, next, at, left)
    left = at
  }
  return { draft: next, lost, lostBoxes, lostTabs }
}
