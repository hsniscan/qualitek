import type { ColumnOptions, OptionsAsked } from '../api/views-client.ts'
import { wrongName } from './column-draft.ts'
import { isBlank, type OwnOption } from './option-draft.ts'

// Other options for a list, before they are asked for (decision 0031, "6b-4'ün tarifi", Parça C). Plain data and
// functions; what is as it was is not a change. The server checks all of it again.

export type ListOption = ColumnOptions['items'][number]
/** The name an option has in the language of the person. */
export type NameOf = (option: ListOption) => string

export interface OptionsDraft {
  /** By the option, as it stands in its box; only where that is not its name. */
  readonly names: Readonly<Record<string, string>>
  /** The new ones, in their order. `id` is of the box alone. */
  readonly added: readonly OwnOption[]
  readonly closed: readonly string[]
  readonly opened: readonly string[]
}
export const NO_CHANGE: OptionsDraft = { names: {}, added: [], closed: [], opened: [] }

/** Whether it can be chosen once this is saved. */
export const isOpenIn = ({ closed, opened }: OptionsDraft, { id, isOpen }: ListOption): boolean =>
  isOpen ? !closed.includes(id) : opened.includes(id)

const without = (names: OptionsDraft['names'], id: string): OptionsDraft['names'] =>
  Object.fromEntries(Object.entries(names).filter(([one]) => one !== id))

export function withName(
  draft: OptionsDraft,
  option: ListOption,
  name: string,
  nameOf: NameOf,
): OptionsDraft {
  const names = without(draft.names, option.id)
  return { ...draft, names: name === nameOf(option) ? names : { ...names, [option.id]: name } }
}

/** What was typed over its name goes with it: one that is turned off keeps the name it has. */
export function turned(draft: OptionsDraft, { id, isOpen }: ListOption): OptionsDraft {
  const [closed, opened] = [draft.closed, draft.opened].map((all) =>
    all.filter((one) => one !== id),
  )
  const isBack = draft.closed.includes(id) || draft.opened.includes(id)
  return {
    ...draft,
    names: without(draft.names, id),
    closed: [...(closed ?? []), ...(isOpen && !isBack ? [id] : [])],
    opened: [...(opened ?? []), ...(!isOpen && !isBack ? [id] : [])],
  }
}

/** Those of the boxes somebody has written in. */
export const newOnes = ({ added }: OptionsDraft): readonly OwnOption[] =>
  added.filter((one) => !isBlank(one))

/** What is sent, in the order of the list: the same draft is the same request. */
export function askedOf(
  draft: OptionsDraft,
  items: readonly ListOption[],
  nameOf: NameOf,
): OptionsAsked {
  const idsOf = (ids: readonly string[]): readonly string[] =>
    items.flatMap(({ id }) => (ids.includes(id) ? [id] : []))
  return {
    names: items.flatMap((item) => {
      const label = draft.names[item.id]?.trim()
      return label === undefined || label === nameOf(item).trim()
        ? []
        : [{ option: item.id, label }]
    }),
    added: newOnes(draft).map(({ name }) => name.trim()),
    closed: idsOf(draft.closed),
    opened: idsOf(draft.opened),
  }
}
export const isNothing = ({ names, added, closed, opened }: OptionsAsked): boolean =>
  names.length + added.length + closed.length + opened.length === 0

export type OptionRule = 'empty' | 'long' | 'unseen' | 'last' | 'full'
/** The first thing that is wrong, from the top. `option`: the row it is said of; null: all of them. */
export function wrongInOptions(
  draft: OptionsDraft,
  { items, limit }: Pick<ColumnOptions, 'items' | 'limit'>,
): { readonly rule: OptionRule; readonly option: string | null } | null {
  const added = newOnes(draft)
  const typed = [
    ...items.flatMap(({ id }) => {
      const name = draft.names[id]
      return name === undefined ? [] : [{ id, name }]
    }),
    ...added,
  ]
  for (const { id, name } of typed) {
    const rule = wrongName(name)?.rule
    if (rule === 'empty' || rule === 'long' || rule === 'unseen') return { rule, option: id }
  }
  if (added.length === 0 && !items.some((item) => isOpenIn(draft, item)))
    return { rule: 'last', option: null }
  return added.length > 0 && items.length + added.length > limit
    ? { rule: 'full', option: null }
    : null
}

/**
 * The same on the list as it is by now. An option that is not there any more goes from it, and the new name of one that
 * somebody else has turned off; `lost`: what these were called. What somebody else has turned the same way is done.
 */
export function carriedOptions(
  draft: OptionsDraft,
  was: readonly ListOption[],
  now: readonly ListOption[],
  nameOf: NameOf,
): { readonly draft: OptionsDraft; readonly lost: readonly string[] } {
  const by = new Map(now.map((item) => [item.id, item]))
  const closed = draft.closed.filter((id) => by.get(id)?.isOpen === true)
  const opened = draft.opened.filter((id) => by.get(id)?.isOpen === false)
  const next = { ...draft, closed, opened }
  const stands = ([id]: readonly [string, string]): boolean => {
    const item = by.get(id)
    return item !== undefined && isOpenIn(next, item)
  }
  const names = Object.entries(draft.names)
  const lost = was.filter(
    ({ id }) =>
      ([...draft.closed, ...draft.opened].includes(id) && !by.has(id)) ||
      names.some((one) => one[0] === id && !stands(one)),
  )
  return {
    draft: { ...next, names: Object.fromEntries(names.filter(stands)) },
    lost: lost.map(nameOf),
  }
}
