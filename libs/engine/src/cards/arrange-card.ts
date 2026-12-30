/**
 * Another arrangement of a card for everybody (decision 0032, 7c): from what somebody asks for to the patch, the patch
 * back and what it does, or why it is refused. A request names what its sender was told (card-design.ts), all of it once.
 * What they were not told stays in its box, its box in its tab, and what is hidden stays hidden; nothing in the answer
 * says that there is any. Pure, like planArrange of a table.
 */
import { jsonEqual, setIn } from '@qualitek/definition'
import type { JsonObject } from '@qualitek/definition'
import type { Label } from '../access/column-names.ts'
import type { Runs } from '../access/readiness.ts'
import type { Access } from '../access/types.ts'
import { finish } from '../tables/finish.ts'
import type { TablePatch } from '../tables/finish.ts'
import { namesIn } from '../tables/names.ts'
import { invalid, refused } from '../tables/refusal.ts'
import type { Refused } from '../tables/refusal.ts'
import { arrangeEffect } from './arrange-effect.ts'
import type { ArrangeCardEffect } from './arrange-effect.ts'
import { askedTabs, boxesIn, namesTold, requestProblem, takenProblem } from './arrange-request.ts'
import type { ArrangeCard, AskedBox, AskedTab } from './arrange-request.ts'
import { sharedOf } from './boxes.ts'
import { toldOf } from './card-design.ts'
import type { Told } from './card-design.ts'
import { readerOf } from './fields.ts'
import { DOCUMENT_LIMITS, fitted, isOpenBox, layoutOf, wholeCard } from './whole-card.ts'
import type { CardNames, WholeBox, WholeCard, WholeTab } from './whole-card.ts'

export interface ArrangeCardPlan extends TablePatch {
  readonly recordType: string
  readonly effect: ArrangeCardEffect
}

const NEW_ID = /^[0-9a-f]{12}$/u

// ----------------------------------------------------------------------------- the whole card with it
/**
 * `next` with those of `before` that are kept: each behind what it stood behind, as far as that is still here. So what
 * nobody was told of does not go with its neighbour.
 */
const withKept = (
  before: readonly string[],
  isKept: (one: string) => boolean,
  next: readonly string[],
): readonly string[] =>
  before.reduce<readonly string[]>((now, one, at) => {
    if (!isKept(one)) return now
    const left = before.slice(0, at).findLast((other) => now.includes(other))
    return now.toSpliced(left === undefined ? 0 : now.indexOf(left) + 1, 0, one)
  }, next)

interface Rewrite {
  readonly definition: JsonObject
  readonly before: Told
  readonly names: CardNames
  /** Of a tab or a box that has none yet. */
  readonly idOf: (prefix: 'tab' | 'box', id: string | null) => string
}

function rewritten(
  { tabs: written, hidden }: WholeCard,
  asked: { readonly tabs: readonly AskedTab[]; readonly hidden: readonly string[] },
  { definition, before, names, idOf }: Rewrite,
): WholeCard {
  const toldNames = namesTold(before)
  const isUntold = (name: string): boolean => !toldNames.has(name)
  const toldKeys = new Set([...before.tabs, ...boxesIn(before.tabs)].map(({ key }) => key))
  const askedKeys = new Set([...asked.tabs, ...boxesIn(asked.tabs)].map(({ key }) => key))
  const isGone = ({ key }: { readonly key: string }): boolean =>
    toldKeys.has(key) && !askedKeys.has(key)
  const oldTabs = new Map(written.map((tab) => [tab.key, tab]))
  const oldBoxes = new Map(boxesIn(written).map((box) => [box.key, box]))

  /** As it was in every language, unless it is given another. */
  const labelOf = (
    one: AskedBox | AskedTab,
    old: Pick<WholeBox, 'label'> | undefined,
  ): Label | null => {
    if (one.label === undefined) return old?.label ?? null
    const label = namesIn(definition, one.label.trim())
    const was = one.told?.label ?? {}
    return jsonEqual({ ...was, ...label }, { ...was }) ? (old?.label ?? null) : label
  }

  // what nobody was told of in a box that goes: it stands where it does when it is written nowhere, and what would then
  // stand nowhere is written among the rest
  const homeless = boxesIn(written)
    .filter(isGone)
    .flatMap((box) => box.names.filter((name) => isUntold(name) && /[.:[]/u.test(name)))
  const fieldsOf = ({ key, fields }: AskedBox): readonly string[] => {
    const old = oldBoxes.get(key)?.names ?? []
    if (!isOpenBox(key)) return withKept(old, isUntold, fields)
    // the order here is that of the table: only what would not stand here by itself is written
    const more = fields.filter((name) => names.homeOf(name) !== key && !old.includes(name))
    return [
      ...old.filter((name) => isUntold(name) || fields.includes(name)),
      ...more,
      ...(key === 'rest' ? homeless : []),
    ]
  }
  const boxOf = (box: AskedBox): WholeBox => {
    const old = oldBoxes.get(box.key)
    const { key, isOff } = box
    const id = idOf('box', old?.id ?? null)
    return { key, id, label: labelOf(box, old), isOff, names: fieldsOf(box) }
  }
  const newBoxes = new Map(boxesIn(asked.tabs).map((box) => [box.key, boxOf(box)]))
  const boxAt = (key: string): readonly WholeBox[] => {
    const box = newBoxes.get(key) ?? oldBoxes.get(key)
    return box === undefined ? [] : [{ ...box, id: idOf('box', box.id) }]
  }
  const isKeptBox = (key: string): boolean => !toldKeys.has(key)

  const tabLabel = (tab: AskedTab, old: WholeTab | undefined): Label | null => {
    const label = labelOf(tab, old)
    if (label !== null || tab.told === undefined || tab.key === 'general') return label
    // it had the name of its one box: with others in it, or with another name on that, its own has to be written
    const inside = tab.told.boxes.map(({ key }) => key)
    const isCalledSo = (box: AskedBox): boolean => {
      const was = oldBoxes.get(box.key)
      return jsonEqual(labelOf(box, was), was?.label ?? null)
    }
    const isAsBefore =
      inside.length === tab.boxes.length &&
      tab.boxes.every((box) => inside.includes(box.key) && isCalledSo(box))
    return isAsBefore ? null : tab.told.label
  }
  const tabOf = (tab: AskedTab): WholeTab => {
    const old = oldTabs.get(tab.key)
    const inside = (old?.boxes ?? []).map(({ key }) => key)
    const keys = withKept(
      inside,
      isKeptBox,
      tab.boxes.map(({ key }) => key),
    )
    // what nobody was told of in a tab that goes
    const left = written
      .filter(isGone)
      .flatMap(({ boxes }) => boxes.flatMap(({ key }) => (isKeptBox(key) ? [key] : [])))
    return {
      ...{ key: tab.key, id: idOf('tab', old?.id ?? null), label: tabLabel(tab, old) },
      boxes: [...keys, ...(tab.key === 'general' ? left : [])].flatMap(boxAt),
    }
  }
  const newTabs = new Map(asked.tabs.map((tab) => [tab.key, tabOf(tab)]))
  const order = withKept(
    written.map(({ key }) => key),
    (key) => !toldKeys.has(key),
    asked.tabs.map(({ key }) => key),
  )
  return {
    tabs: order.flatMap((key): readonly WholeTab[] => {
      const own = newTabs.get(key)
      if (own !== undefined) return [own]
      const old = oldTabs.get(key)
      if (old === undefined) return []
      const boxes = old.boxes.flatMap((box) => boxAt(box.key))
      return [{ ...old, id: idOf('tab', old.id), boxes }]
    }),
    hidden: [
      ...hidden.filter((name) => isUntold(name) || asked.hidden.includes(name)),
      ...asked.hidden.filter((name) => !hidden.includes(name)),
    ],
  }
}

// ----------------------------------------------------------------------------- the plan
/** What has an id keeps it; `newId` comes from the caller, who makes twelve hex digits at random. */
function ids(whole: WholeCard, newId: () => string): Rewrite['idOf'] {
  const used = new Set([...whole.tabs, ...boxesIn(whole.tabs)].map(({ id }) => id))
  return (prefix, known) => {
    if (known !== null) return known
    const digits = newId()
    const id = `${prefix}_${digits}`
    if (!NEW_ID.test(digits) || used.has(id))
      throw new RangeError(`'${digits}' cannot be the id of a new ${prefix}`)
    used.add(id)
    return id
  }
}

/**
 * `access`: of `definition`, and of the person who asks: whether they may arrange a card at all the caller has asked.
 * RangeError when `newId` gives no such id, or one twice.
 */
export function planArrangeCard(
  definition: JsonObject,
  access: Access,
  request: ArrangeCard,
  newId: () => string,
  runs?: Runs,
): ArrangeCardPlan | Refused {
  const { type } = request
  const reader = readerOf(access, type, runs)
  const found = reader && wholeCard(definition, access.compiled, type)
  const tell = (whole: WholeCard, names: CardNames): Told | null => {
    // anew each time: it hands out every column once
    const shared = reader && sharedOf({ ...reader, writer: null })
    return shared && toldOf(shared, whole, names)
  }
  const before = found && tell(found.whole, found.names)
  if (!found || !before) return refused({ code: 'not_found' })
  const { whole, names } = found
  const tabs = askedTabs(before, request)
  const { hidden } = request
  const problem = requestProblem(before, request, tabs, names)
  if (problem !== null) return problem

  const rewrite = { definition, before, names, idOf: ids(whole, newId) }
  const next = fitted(rewritten(whole, { tabs, hidden }, rewrite), names, DOCUMENT_LIMITS)
  const after = tell(next, names) ?? before
  const taken = takenProblem(tabs, after)
  if (taken !== null) return taken
  const tables = [...access.compiled.tables.values()].filter(
    ({ recordType }) => recordType === type,
  )
  const label = access.compiled.types.get(type)?.label ?? {}
  const effect = arrangeEffect(label, before, after, tables)
  if (effect === null) return invalid('$', 'same')
  const path = ['record_types', type, 'card_layout']
  const done = finish(definition, setIn(definition, path, layoutOf(next)))
  return done.ok ? { ...done, recordType: type, effect } : done
}
