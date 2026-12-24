/**
 * The name of a record, put together from its key fields (decision 0019 §3). `record.key` holds the parts joined by
 * '|'; inside a part '\', '|' and a leading '@' are escaped, and a part that begins with '@' names a party by its key,
 * which never changes, so that a new name of the party changes no record.
 */
import type { JsonValue } from '@qualitek/definition'
import type { FieldCode } from './errors.ts'
import { LIMITS } from './limits.ts'
import { plainNumber } from './numbers.ts'
import { isLonger } from './text.ts'
import type { RecordModel } from './types.ts'

const PARTY = '@'

/** A part as it is written into a key. */
export const escapedPart = (text: string): string => text.replace(/[\\|]|^@/gu, (c) => `\\${c}`)

/** The parts of a stored key, still escaped. */
export function splitKey(key: string): readonly string[] {
  // each match is a part with the bar before it; the first part has none
  return Array.from(`|${key}`.matchAll(/\|((?:[^\\|]|\\.)*)/gsu), ([, part = '']) => part)
}

/** What a key is made of. */
export interface KeySource {
  /** The value of a field of `data`; undefined or null when there is none. */
  readonly value: (field: string) => JsonValue | undefined
  /** `party.key` of a party; every party a record names is one of the project. */
  readonly partyKey: (partyId: string) => string
  /** `record.key` of the record a link points to; null: there is no link. */
  readonly targetKey: (field: string) => string | null
}

/** Not where the rest says nothing: that would look like no link at all. */
const isHead = (head: readonly string[], parts: readonly string[]): boolean =>
  head.every((part, i) => part === parts[i]) && parts.slice(head.length).some((p) => p !== '')

/** By what the value is, not by what its field says: a field may have had another type before. */
function valuePart(value: JsonValue): string {
  if (typeof value === 'number') return plainNumber(value)
  return escapedPart(typeof value === 'string' ? value : JSON.stringify(value))
}

/** For each key field the parts it gives, as they are written into the key: joined by '|' they are the whole of it. */
export function keyPartsOf(model: RecordModel, source: KeySource): readonly (readonly string[])[] {
  const full = model.key.map(({ field, as, empties }): readonly string[] => {
    if (as === 'link') {
      const key = source.targetKey(field)
      return key === null ? Array.from({ length: empties }, () => '') : splitKey(key)
    }
    const value = source.value(field) ?? null
    if (value === null) return ['']
    const isParty = as === 'party' && typeof value === 'string'
    return [isParty ? `${PARTY}${escapedPart(source.partyKey(value))}` : valuePart(value)]
  })
  // a record and the one it stands on may both begin with the same third one: that is written once
  return full.map((parts, i) => {
    const head = full[model.key[i]?.repeats ?? -1]
    return head !== undefined && isHead(head, parts) ? parts.slice(head.length) : parts
  })
}

export type BuiltKey =
  { readonly key: string } | { readonly code: Extract<FieldCode, 'key_empty' | 'key_too_long'> }

/** Of a type that has a key; where there is none the record goes by its id. */
export function buildKey(model: RecordModel, source: KeySource): BuiltKey {
  const parts = keyPartsOf(model, source).flat()
  if (parts.every((part) => part === '')) return { code: 'key_empty' }
  const key = parts.join('|')
  return isLonger(key, LIMITS.key) ? { code: 'key_too_long' } : { key }
}

/** The key of a record beside others whose keys are shown already: without the parts it shares with one of them. */
export function shortKey(key: string, beside: readonly string[]): string {
  const parts = splitKey(key)
  const heads = beside.map(splitKey).filter((head) => isHead(head, parts))
  const longest = heads.reduce((n, head) => Math.max(n, head.length), 0)
  return parts.slice(longest).join('|')
}

/** A part of a stored key as it is meant: a text, or the key of a party. */
export type PlainPart = { readonly text: string } | { readonly party: string }

const plain = (part: string): string => part.replace(/\\(.)/gsu, '$1')

export const keyParts = (key: string): readonly PlainPart[] =>
  splitKey(key).map((part) =>
    part.startsWith(PARTY) ? { party: plain(part.slice(1)) } : { text: plain(part) },
  )

/** Stands between the parts for whoever reads them. */
export const BETWEEN = ' / '

/** As people read it. `partyName` is asked with `party.key`. A part without a value is not shown. */
export function showKey(key: string, partyName: (partyKey: string) => string): string {
  return keyParts(key)
    .map((part) => ('party' in part ? partyName(part.party) : part.text))
    .filter((text) => text !== '')
    .join(BETWEEN)
}
