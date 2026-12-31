import type { ColumnType, NewColumn, TableDesign } from '../api/views-client.ts'
import type { GridColumn } from '../grid/types.ts'
import {
  BLANK_OPTIONS,
  isBlank,
  looks,
  MIN_OPTIONS,
  writtenIn,
  type OwnOption,
} from './option-draft.ts'

// The column somebody describes (decision 0031, section 3), before it is asked for. The server checks all of it again.

/** In the order they are offered. */
export const COLUMN_TYPES = [
  'text',
  'number',
  'date',
  'boolean',
  'choice',
  'user',
  'party',
] as const satisfies readonly ColumnType[]
export const COLUMN_UNITS = ['mm', 'in', 'm', 'kg', '°C', 'bar', '%'] as const
export const MAX_LABEL = 60
export const MAX_DECIMALS = 3
/** As the server: what cannot be seen, or is drawn as nothing. */
export const UNSEEN = /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u

export interface ColumnDraft {
  readonly label: string
  /** Null: not chosen yet. Nothing is chosen for them, for it cannot be changed afterwards. */
  readonly type: ColumnType | null
  /** Empty: none. */
  readonly unit: string
  readonly decimals: number
  readonly happened: boolean
  readonly after: string
  /** Of a choice: a ready list, or options of its own. Both stay while the other one is looked at. */
  readonly source: 'list' | 'own'
  /** The ready list; null: not chosen yet. */
  readonly list: string | null
  readonly options: readonly OwnOption[]
}

export const EMPTY_DRAFT: ColumnDraft = {
  ...{ label: '', type: null, unit: '', decimals: MAX_DECIMALS, happened: true, after: '' },
  ...{ source: 'list', list: null, options: BLANK_OPTIONS },
}

export type Wrong =
  | { readonly at: 'label'; readonly rule: 'empty' | 'long' | 'unseen' | 'same' }
  | { readonly at: 'type'; readonly rule: 'none' }
  | { readonly at: 'list'; readonly rule: 'unlisted' | 'lost' }
  | {
      readonly at: 'options'
      readonly rule: 'few' | 'option_long' | 'option_unseen' | 'option_same' | 'refused'
      /** The box it is said of; null: all of them. */
      readonly option: string | null
    }

/** What is wrong with a name; null: nothing. */
export function wrongName(label: string): Wrong | null {
  const name = label.trim()
  if (name === '') return { at: 'label', rule: 'empty' }
  if (Array.from(name).length > MAX_LABEL) return { at: 'label', rule: 'long' }
  if (UNSEEN.test(name)) return { at: 'label', rule: 'unseen' }
  return null
}
const OPTION_RULES = { long: 'option_long', unseen: 'option_unseen' } as const
/** What is wrong with the options of its own, the first of them. */
function wrongOptions(options: readonly OwnOption[]): Wrong | null {
  const before = new Set<string>()
  for (const one of options) {
    if (isBlank(one)) continue
    const rule = wrongName(one.name)?.rule
    if (rule === 'long' || rule === 'unseen')
      return { at: 'options', rule: OPTION_RULES[rule], option: one.id }
    const seen = looks(one.name)
    if (before.has(seen)) return { at: 'options', rule: 'option_same', option: one.id }
    before.add(seen)
  }
  return before.size < MIN_OPTIONS ? { at: 'options', rule: 'few', option: null } : null
}
/** What is wrong with it, the first thing from the top; null: it can be asked for. */
export function wrongIn({ label, type, source, list, options }: ColumnDraft): Wrong | null {
  const wrong = wrongName(label)
  if (wrong !== null) return wrong
  if (type === null) return { at: 'type', rule: 'none' }
  if (type !== 'choice') return null
  if (source === 'own') return wrongOptions(options)
  return list === null ? { at: 'list', rule: 'unlisted' } : null
}
/**
 * What the server has found wrong with a column that was checked here first: only what it takes its values from can be
 * another thing there. Null: neither.
 */
export function wrongThere({ list, options }: NewColumn): Wrong | null {
  if (list !== undefined) return { at: 'list', rule: 'lost' }
  return options === undefined ? null : { at: 'options', rule: 'refused', option: null }
}

/** Null: `wrongIn` says why. */
export function columnOf(draft: ColumnDraft): NewColumn | null {
  const { type, after, unit, decimals, happened, source, list, options } = draft
  if (type === null || wrongIn(draft) !== null) return null
  return {
    ...{ label: draft.label.trim(), type, after },
    ...(type === 'number' ? { ...(unit === '' ? {} : { unit }), decimals } : {}),
    ...(type === 'date' && happened ? { happened: true } : {}),
    ...(type !== 'choice'
      ? {}
      : source === 'own'
        ? { options: writtenIn(options) }
        : { list: list ?? '' }),
  }
}

/** The same for a group: it goes at the end of each item, and the server takes no place for it. */
export const withoutPlace = (column: NewColumn): Omit<NewColumn, 'after'> =>
  Object.fromEntries(Object.entries(column).filter(([key]) => key !== 'after')) as unknown as Omit<
    NewColumn,
    'after'
  >

/** What they typed, to be read again; empty: nothing. */
export const typedText = ({ label, options }: ColumnDraft): string =>
  [label.trim(), ...writtenIn(options)].filter((name) => name !== '').join(', ')
/** Something was typed or chosen that would be missed. */
export const isTyped = (draft: ColumnDraft): boolean =>
  typedText(draft) !== '' || draft.list !== null

type Places = TableDesign['places']
const GROUP = 'group:'
export const isGroup = (after: string): boolean => after.startsWith(GROUP)

/** The columns of the table that stand at a place: one, or all of a group. */
export function columnsAt<C extends Pick<GridColumn, 'path' | 'top'>>(
  after: string,
  columns: readonly C[],
): readonly C[] {
  if (!isGroup(after)) return columns.filter(({ path }) => path === after)
  const [group = '', item] = after.slice(GROUP.length).split(':')
  return columns.filter(({ top }) =>
    item === undefined ? top?.id.startsWith(`${group}.`) : top?.id === `${group}.${item}`,
  )
}

/** Beside the column somebody was at; without one, or where nothing can be added beside it, at the end. */
export function placeBeside(
  path: string | null,
  places: Places,
  columns: readonly GridColumn[],
): string {
  const beside =
    path === null
      ? undefined
      : places.find(({ after }) => columnsAt(after, columns).some((one) => one.path === path))
  return (beside ?? places.at(-1))?.after ?? ''
}
