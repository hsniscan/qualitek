/**
 * What may be written into one field, as far as the page needs to know it: for the window a record is added in
 * (form-definition.ts) and for a cell of a table (cell-write.ts). The server checks every value again (checkWrite).
 */
import type { AccessStep } from '@qualitek/definition'
import type { RecordField, RecordModel } from '../records/model/types.ts'
import { opensOnlyOwn } from './create.ts'
import type { RecordGrant } from './grant.ts'

export type Known = Exclude<RecordField, { readonly type: 'group' }>

/** No request does: it is worked out, or a rule writes it beside a value. */
export const engineWrites = (field: RecordField): boolean =>
  field.type === 'closed' || 'byRule' in field

/** Nor can a file be sent yet (İş 5-7). */
export const isShut = (field: RecordField): boolean => engineWrites(field) || field.type === 'file'

export interface FoundInModel {
  readonly field: Known
  /** False: its item is out of use, and only a record that has something in it keeps the item. */
  readonly active: boolean
}

/** The field as the record functions write it; undefined: there is none, or the item does not have it. */
export function modelField(
  model: RecordModel,
  { path, item }: Pick<AccessStep, 'path' | 'item'>,
): FoundInModel | undefined {
  const [head = '', name = ''] = path.split('.')
  const field = model.fields.get(head)
  if (field === undefined) return undefined
  if (field.type !== 'group') return { field, active: true }
  const own = field.items.get(item ?? '')
  const part = own?.fields.get(name)
  return own === undefined || part === undefined ? undefined : { field: part, active: own.active }
}

/** The engine writes it for a role that opens records of its own party only. */
export const isOwnParty = (
  { partyField }: RecordModel,
  create: RecordGrant<'create'>,
  path: string,
): boolean => path === partyField && create.permits.some(opensOnlyOwn)

/**
 * Whether a new record is surely refused without it, whoever adds it. Not when the engine fills it in, when a condition
 * may do without it, and of a file, which cannot be sent yet and only makes a warning.
 */
export const isAlwaysNeeded = (field: Known): boolean =>
  field.required &&
  field.visibleWhen === null &&
  field.type !== 'file' &&
  !('preset' in field && field.preset !== null)

/** The same of one person, for whom the engine may write the owner. */
export const isNeeded = (
  model: RecordModel,
  create: RecordGrant<'create'>,
  field: Known,
): boolean => isAlwaysNeeded(field) && !isOwnParty(model, create, field.path)

export interface FieldLimits {
  readonly decimals?: number
  /** Of a number. */
  readonly min?: number
  /** Of a number; of a text its length. */
  readonly max?: number
  readonly pattern?: string
  readonly many?: true
}

/** What the type of the field allows; nothing where it says nothing. */
export function limitsOf(field: Known): FieldLimits {
  const said = <K extends string>(name: K, value: number | null): Partial<Record<K, number>> =>
    value === null ? {} : ({ [name]: value } as Partial<Record<K, number>>)
  switch (field.type) {
    case 'text':
    case 'long_text':
      return {
        max: field.max,
        ...(field.pattern === null ? {} : { pattern: field.pattern.source }),
      }
    case 'number':
      return {
        ...said('min', field.min),
        ...said('max', field.max),
        ...said('decimals', field.decimals),
      }
    case 'range':
      return said('decimals', field.decimals)
    case 'choice':
      return field.many ? { many: true } : {}
    default:
      return {}
  }
}
