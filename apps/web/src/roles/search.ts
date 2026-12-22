import type { Locale } from '../messages.ts'
import type { ProjectRoles } from '../api/roles-client.ts'
import type { RecordType } from './grants.ts'
import type { RoleNames } from './names.ts'

// Finding a box among a dozen modules, some thirty tables and hundreds of fields.

/** Letters as people type them in a hurry: no case, no dots and hooks ("cizim" finds "Çizim"). */
export const plain = (text: string, locale: Locale): string =>
  text
    .toLocaleLowerCase(locale)
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()

export interface FoundType {
  readonly type: RecordType
  /** The fields that match; null: the table itself does, with all of its fields. */
  readonly fields: ReadonlySet<string> | null
}

/** Module -> what of it matches. */
export type Found = ReadonlyMap<string, readonly FoundType[]>

/** One letter is in nearly every field. */
const LETTERS_FOR_FIELDS = 2

/** Null when nothing is searched for: everything is there. */
export function search(
  query: string,
  { modules, types }: Pick<ProjectRoles, 'modules' | 'types'>,
  names: RoleNames,
  locale: Locale,
): Found | null {
  const wanted = plain(query, locale)
  if (wanted === '') return null
  const matches = (text: string): boolean => plain(text, locale).includes(wanted)
  const foundIn = (type: RecordType): readonly FoundType[] => {
    if (matches(names.type(type.id))) return [{ type, fields: null }]
    if (wanted.length < LETTERS_FOR_FIELDS) return []
    const fields = type.fields.filter((field) =>
      [field, ...field.parts].some((part) => matches(names.fieldPart(part))),
    )
    return fields.length === 0 ? [] : [{ type, fields: new Set(fields.map(({ path }) => path)) }]
  }
  return new Map(
    modules.flatMap(({ id }) => {
      const own = types.filter(({ module }) => module === id)
      if (matches(names.module(id))) {
        return [[id, own.map((type) => ({ type, fields: null }))] as const]
      }
      const found = own.flatMap(foundIn)
      return found.length === 0 ? [] : [[id, found] as const]
    }),
  )
}
