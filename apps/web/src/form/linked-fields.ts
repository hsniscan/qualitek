import type { JsonObject } from '@qualitek/engine/records'
import type { ReadRecord, ResolvedCells, ResolveAsked } from '../api/records-client.ts'
import type { RecordFieldError } from '../api/record-refusals.ts'
import { namesAt } from '../grid/write/cell-names.ts'
import { plainOf } from '../grid/write/cell-spot.ts'
import { fieldsOf } from './draft.ts'
import type { FormDefinition, FormField } from './types.ts'

// A link in the window a record is opened in (decision 0024, section 10.3): its number is typed, as into a cell of a
// table, and looked up when the record is saved. Nothing is opened with a number that is not there: it is said at the
// field, and the field may be left empty.

export const isLink = ({ rule }: FormField): boolean => rule.type === 'link'

export const asTyped = (field: FormField): FormField => ({
  ...field,
  isShort: true,
  rule: { type: 'text', required: field.rule.required },
})

/** Null: nobody could be asked. */
export type ResolveNames = (
  type: string,
  asked: Omit<ResolveAsked, 'person'>,
) => Promise<ResolvedCells | null>

type Answer = ResolvedCells['resolved'][number]
const codeOf = (answer: Answer | undefined): string => {
  if (answer === undefined) return 'lookup_unread'
  return 'many' in answer ? 'several_found' : 'link_not_found'
}

export type Linked =
  { readonly values: JsonObject } | { readonly fields: readonly RecordFieldError[] }

/** What was typed, with the records the numbers stand for; or the fields with a number that stands for none. */
export async function linkedIn(
  form: FormDefinition,
  values: JsonObject,
  resolve: ResolveNames,
): Promise<Linked> {
  const typed = fieldsOf(form)
    .filter(isLink)
    .flatMap(({ path }) => {
      const text = values[path]
      return typeof text === 'string' ? [{ path, text }] : []
    })
  const found = await Promise.all(
    typed.map(async ({ path, text }) => {
      const answer = await resolve(form.recordType, { field: path, resolve: [{ text }] })
      return { path, one: answer?.resolved[0] }
    }),
  )
  const wrong = found.flatMap(({ path, one }) =>
    one !== undefined && 'id' in one ? [] : [{ path, code: codeOf(one) }],
  )
  if (wrong.length > 0) return { fields: wrong }
  const links = found.flatMap(({ path, one }) =>
    one !== undefined && 'id' in one ? [[path, { id: one.id }] as const] : [],
  )
  return { values: { ...values, ...Object.fromEntries(links) } }
}

/** The record as the window would have it typed: of each link its number, or what they typed for the same record. */
export function asIfTyped(
  form: FormDefinition,
  record: ReadRecord,
  { typed, sent }: { readonly typed: JsonObject; readonly sent: JsonObject },
): ReadRecord {
  const links = fieldsOf(form)
    .filter(isLink)
    .map(({ path }) => {
      const stands = record.values[path]
      const [one] = namesAt(record.values, { field: path })
      const isSame = one !== undefined && plainOf(sent[path]) === plainOf({ id: one.id })
      // Something is linked that is not told: nor is that there is.
      const isUntold = one === undefined && plainOf(stands) !== ''
      return { path, name: isSame ? typed[path] : (one?.name ?? null), isUntold }
    })
  return {
    ...record,
    values: {
      ...record.values,
      ...Object.fromEntries(links.map(({ path, name }) => [path, name])),
    },
    closed: [...record.closed, ...links.flatMap(({ path, isUntold }) => (isUntold ? [path] : []))],
  }
}
