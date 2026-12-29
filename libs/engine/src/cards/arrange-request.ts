/**
 * What somebody asks a card to be (decision 0032, 7c), and whether they can ask for it: everything they were told, once,
 * and nothing else. What is wrong is said without a name: one they do not see is refused in the words for one there is not.
 */
import { jsonEqual } from '@qualitek/definition'
import type { Label } from '../access/column-names.ts'
import { labelProblem } from '../tables/column.ts'
import { looks } from '../tables/names.ts'
import { invalid } from '../tables/refusal.ts'
import type { Refused } from '../tables/refusal.ts'
import type { Told, ToldBox, ToldTab } from './card-design.ts'
import { isOpenBox } from './whole-card.ts'
import type { CardNames } from './whole-card.ts'

export interface ArrangedBoxInput {
  /** As the design has it; null: a new one. */
  readonly id: string | null
  /** One name for all languages. Left out: it is called what it is called, in each of them. */
  readonly label?: string | undefined
  /** Closed for everybody. Left out: it is open. */
  readonly off?: boolean | undefined
  /** The names as the design has them. With none the box goes; but for 'rest' and 'custom', which are always there. */
  readonly fields: readonly string[]
}
export interface ArrangedTabInput {
  readonly id: string | null
  readonly label?: string | undefined
  /** With nothing in any of them the tab goes. */
  readonly boxes: readonly ArrangedBoxInput[]
}
/** The whole card as it shall be, and not what is another in it. */
export interface ArrangeCard {
  readonly type: string
  readonly tabs: readonly ArrangedTabInput[]
  readonly hidden: readonly string[]
}

/** Of what a request names; the definition takes more, for what its sender was not told (DOCUMENT_LIMITS). */
export const CARD_LIMITS = { tabs: 30, boxes: 100, fields: 400 } as const

// ----------------------------------------------------------------------------- what is asked for
/** `at`: where in the request; `told`: what it was; undefined: it is new. */
export interface AskedBox {
  readonly at: string
  readonly key: string
  readonly told: ToldBox | undefined
  readonly label: string | undefined
  readonly isOff: boolean
  readonly fields: readonly string[]
}
export interface AskedTab {
  readonly at: string
  readonly key: string
  readonly told: ToldTab | undefined
  readonly label: string | undefined
  readonly boxes: readonly AskedBox[]
}

const isOnce = (all: readonly unknown[]): boolean => new Set(all).size === all.length
export const boxesIn = <T>(tabs: readonly { readonly boxes: readonly T[] }[]): readonly T[] =>
  tabs.flatMap(({ boxes }) => boxes)
export const namesTold = ({ tabs, hidden }: Told): ReadonlySet<string> =>
  new Set([...boxesIn(tabs).flatMap(({ fields }) => fields), ...hidden].map(({ name }) => name))

/** Every id is told, and used once; what is the card's own stands where it always does. */
function areIdsRight(told: Told, tabs: ArrangeCard['tabs']): boolean {
  const areRight = (
    asked: readonly { readonly id: string | null }[],
    known: readonly { readonly id: string }[],
  ): boolean => {
    const ids = asked.flatMap(({ id }) => id ?? [])
    return isOnce(ids) && ids.every((id) => known.some((one) => one.id === id))
  }
  const open = (tabs[0]?.boxes ?? []).filter(({ id }) => isOpenBox(id))
  return (
    tabs[0]?.id === 'general' &&
    open.length === 2 &&
    areRight(tabs, told.tabs) &&
    areRight(boxesIn(tabs), boxesIn(told.tabs))
  )
}

/**
 * What is wrong with what the request names, or null. One that is not told, one there is not, one that is named twice and
 * one that is left out are one refusal, which says neither the name nor where it is.
 */
function namesProblem(told: Told, { tabs, hidden }: ArrangeCard): Refused | null {
  if (!areIdsRight(told, tabs)) return invalid('tabs', 'enum')
  const asked = [...boxesIn(tabs).flatMap(({ fields }) => fields), ...hidden]
  const known = namesTold(told)
  if (!isOnce(asked) || asked.length !== known.size || !asked.every((name) => known.has(name)))
    return invalid('fields', 'enum')
  return null
}

/** A table is moved with its box, and never without; one that was hidden may stay so, or get a box. */
function tableProblem(told: Told, { tabs, hidden }: ArrangeCard): Refused | null {
  const homes = new Map<string, string | null>([
    ...told.hidden.flatMap(({ name, table }) => (table ? [[name, null] as const] : [])),
    ...boxesIn(told.tabs).flatMap(({ id, fields }) =>
      fields.flatMap(({ name, table }) => (table ? [[name, id] as const] : [])),
    ),
  ])
  if (hidden.some((name) => homes.get(name) != null)) return invalid('hidden', 'table')
  const isWrong = ({ id, fields }: ArrangedBoxInput): boolean =>
    fields.some((name) => homes.has(name) && (fields.length > 1 || homes.get(name) !== id))
  return boxesIn(tabs).some(isWrong) ? invalid('fields', 'table') : null
}

/** What stays when what is empty has gone. */
export function askedTabs(told: Told, { tabs }: ArrangeCard): readonly AskedTab[] {
  return tabs
    .map(({ id, label, boxes }, i): AskedTab => {
      const at = `tabs/${String(i)}`
      const own = told.tabs.find((tab) => tab.id === id)
      return {
        ...{ at, key: own?.key ?? `new ${at}`, told: own, label },
        boxes: boxes.flatMap((box, j): readonly AskedBox[] => {
          if (box.fields.length === 0 && !isOpenBox(box.id)) return []
          const place = `${at}/boxes/${String(j)}`
          const was = boxesIn(told.tabs).find((one) => one.id === box.id)
          const more = { label: box.label, isOff: box.off === true, fields: box.fields }
          return [{ at: place, key: was?.key ?? `new ${place}`, told: was, ...more }]
        }),
      }
    })
    .filter(({ boxes }) => boxes.length > 0)
}

function sizeProblem(tabs: readonly AskedTab[], hidden: readonly string[]): Refused | null {
  const boxes = boxesIn(tabs)
  const fields = boxes.reduce((sum, box) => sum + box.fields.length, hidden.length)
  if (tabs.length > CARD_LIMITS.tabs) return invalid('tabs', 'maxItems')
  if (boxes.length > CARD_LIMITS.boxes) return invalid('boxes', 'maxItems')
  return fields > CARD_LIMITS.fields ? invalid('fields', 'maxItems') : null
}

/** Whether the names that are given can be, but for what else is called so; 'custom' is never closed. */
function labelsProblem(tabs: readonly AskedTab[], { isTable }: CardNames): Refused | null {
  const problemOf = (
    { at, told, label }: AskedBox | AskedTab,
    { isFixed, isNeeded }: { readonly isFixed: boolean; readonly isNeeded: boolean },
  ): Refused | null => {
    if (label === undefined)
      return told === undefined && isNeeded ? invalid(`${at}/label`, 'required') : null
    const wrong = isFixed ? 'fixed' : labelProblem(label.trim())
    return wrong === null ? null : invalid(`${at}/label`, wrong)
  }
  const problems = tabs.flatMap((tab) => [
    problemOf(tab, { isFixed: tab.key === 'general', isNeeded: true }),
    ...tab.boxes.flatMap((box) => [
      problemOf(box, { isFixed: isOpenBox(box.key), isNeeded: !box.fields.some(isTable) }),
      box.key === 'custom' && box.isOff ? invalid(`${box.at}/off`, 'fixed') : null,
    ]),
  ])
  return problems.find((one) => one !== null) ?? null
}

/** Also of what is dropped for being empty: what was asked for is kept as it was asked. */
function droppedProblem({ tabs }: ArrangeCard): Refused | null {
  const given = tabs.flatMap(({ label, boxes }, i) => [
    { at: `tabs/${String(i)}/label`, label },
    ...boxes.map((box, j) => ({
      ...{ at: `tabs/${String(i)}/boxes/${String(j)}/label`, label: box.label },
    })),
  ])
  for (const { at, label } of given) {
    const wrong = label === undefined ? null : labelProblem(label.trim())
    if (wrong !== null) return invalid(at, wrong)
  }
  return null
}

/** What is wrong with it by itself, or null; whether a name is in use takenProblem says. */
export const requestProblem = (
  told: Told,
  request: ArrangeCard,
  asked: readonly AskedTab[],
  names: CardNames,
): Refused | null =>
  namesProblem(told, request) ??
  tableProblem(told, request) ??
  sizeProblem(asked, request.hidden) ??
  labelsProblem(asked, names) ??
  droppedProblem(request)

/** Whether something beside it looks the same in one of the languages. */
const isTaken = (label: Label, others: readonly (Label | null)[]): boolean =>
  others.some((other) =>
    Object.entries(label).some(
      ([language, name]) =>
        other !== null &&
        Object.hasOwn(other, language) &&
        looks(other[language] ?? '') === looks(name),
    ),
  )

/** A name that is given now must not look like that of another tab, or of another box of its tab. */
export function takenProblem(asked: readonly AskedTab[], after: Told): Refused | null {
  const problemAmong = (
    ones: readonly (AskedBox | AskedTab)[],
    told: readonly (ToldBox | ToldTab)[],
  ): Refused | null => {
    const wrong = ones.find((one) => {
      const label = told.find(({ key }) => key === one.key)?.label
      if (one.label === undefined || label == null) return false
      if (one.told?.label != null && jsonEqual({ ...one.told.label }, { ...label })) return false
      return isTaken(
        label,
        told.filter(({ key }) => key !== one.key).map((other) => other.label),
      )
    })
    return wrong === undefined ? null : invalid(`${wrong.at}/label`, 'uniqueItems')
  }
  const problems = [
    problemAmong(asked, after.tabs),
    ...asked.map((tab) =>
      problemAmong(tab.boxes, after.tabs.find(({ key }) => key === tab.key)?.boxes ?? []),
    ),
  ]
  return problems.find((one) => one !== null) ?? null
}
