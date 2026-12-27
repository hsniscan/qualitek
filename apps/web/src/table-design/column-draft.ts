import type { ColumnType, NewColumn, TableDesign } from '../api/views-client.ts'
import type { GridColumn } from '../grid/types.ts'

// The column somebody describes (decision 0031, section 3), before it is asked for. The server checks all of it again.

/** In the order they are offered. */
export const COLUMN_TYPES = [
  'text',
  'number',
  'date',
  'boolean',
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
}

export const EMPTY_DRAFT: ColumnDraft = {
  ...{ label: '', type: null, unit: '', decimals: MAX_DECIMALS, happened: true, after: '' },
}

export type Wrong =
  | { readonly at: 'label'; readonly rule: 'empty' | 'long' | 'unseen' | 'same' }
  | { readonly at: 'type'; readonly rule: 'none' }

/** What is wrong with a name; null: nothing. */
export function wrongName(label: string): Wrong | null {
  const name = label.trim()
  if (name === '') return { at: 'label', rule: 'empty' }
  if (Array.from(name).length > MAX_LABEL) return { at: 'label', rule: 'long' }
  if (UNSEEN.test(name)) return { at: 'label', rule: 'unseen' }
  return null
}
/** What is wrong with it, the first thing from the top; null: it can be asked for. */
export const wrongIn = ({ label, type }: ColumnDraft): Wrong | null =>
  wrongName(label) ?? (type === null ? { at: 'type', rule: 'none' } : null)

/** Null: `wrongIn` says why. */
export function columnOf(draft: ColumnDraft): NewColumn | null {
  const { type, after, unit, decimals, happened } = draft
  if (type === null || wrongIn(draft) !== null) return null
  return {
    ...{ label: draft.label.trim(), type, after },
    ...(type === 'number' ? { ...(unit === '' ? {} : { unit }), decimals } : {}),
    ...(type === 'date' && happened ? { happened: true } : {}),
  }
}

/** Something was typed that would be missed. */
export const isTyped = ({ label }: ColumnDraft): boolean => label.trim() !== ''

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
