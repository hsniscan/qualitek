import type { DesignBox, DesignField, DesignTab } from '../api/card-design-client.ts'
import {
  boxesIn,
  draftOf,
  fieldsIn,
  GENERAL,
  isOpenBox,
  isTable,
  namesOf,
  placesIn,
  withBox,
  withHidden,
  withMoved,
  withTab,
  type Arrangeable,
  type CardDraft,
  type DraftBox,
  type DraftTab,
} from './card-draft.ts'

// What somebody has arranged, on the card as it is by now (decision 0032, 7c). Only what they have moved is moved there
// too: everything else stands where everybody has it by now, what has come as well as what somebody else has moved.

export interface Carried {
  readonly draft: CardDraft
  /** What they had moved to where nothing can be moved any more: it stands where everybody has it. */
  readonly lost: readonly DesignField[]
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
  const tab = inTab && tabNow(was, now, inTab.id)
  const before = inTab?.boxes.find((box) => box.id === id)
  const isIt = (box: DesignBox): boolean => shares(box, before)
  const isSame = (box: DesignBox): boolean =>
    before?.label == null
      ? box.label === null && !isOpenBox(box.id) && isIt(box)
      : isCalledSame(boxesIn(was), id, all, box.id)
  const same = (tab?.boxes ?? []).filter(isSame)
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

export function carriedDraft(was: Arrangeable, now: Arrangeable, draft: CardDraft): Carried {
  const told = fieldsIn(now)
  const [before, places] = [placesIn(draftOf(was)), placesIn(draftOf(now))]
  let next = draftOf(now)
  const lost: DesignField[] = []

  /** The new tab is there by now, also when somebody else has made one of the same name; one that is gone is not. */
  const tabOf = ({ key, id, name }: DraftTab): string => {
    if (id !== null) return tabNow(was, now, id)?.id ?? GENERAL
    const [called = ''] = namesOf([], { id, name })
    const same = next.tabs.find((tab) => namesOf(now.tabs, tab).includes(called))
    if (same !== undefined) return same.key
    next = withTab(next, { key, id, name, boxes: [] })
    return key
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
    return box.key
  }

  for (const tab of draft.tabs)
    for (const box of tab.boxes) {
      const names = putInto(was, box).filter((name) => told.has(name))
      if (names.length === 0) continue
      const key = boxOf(tab, box)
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
  return { draft: next, lost }
}
