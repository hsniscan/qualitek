/**
 * The links other records may point to this one by, as far as a person may know of them (decision 0032, part A): the card
 * names a tab or a box after each, and `/linked` reads them. Both ask here, so neither tells of one the other keeps.
 */
import { inOneLine } from '../access/column-names.ts'
import type { Label } from '../access/column-names.ts'
import type { RecordGrant } from '../access/grant.ts'
import type { Access } from '../access/types.ts'

export interface LinkedSet {
  readonly type: string
  readonly field: string
  readonly label: Label
  readonly isKeyPart: boolean
  /** To read the type; which records are told as linked hangs on the field as well (showsField, row-filter.ts). */
  readonly grant: RecordGrant<'read'>
}

export function linkedSets(access: Access, type: string): readonly LinkedSet[] {
  const seen = (access.compiled.cards.get(type)?.linkedBy ?? []).flatMap((linked) => {
    const read = access.record(linked.type, 'read')
    const isSeen = read?.permits.some(({ visible }) => visible.has(linked.field)) === true
    return read === null || !isSeen ? [] : [{ ...linked, grant: read }]
  })
  return seen.map(({ typeLabel, fieldLabel, ...set }) => {
    // One of its own kind needs the field as well: "Weld" on the card of a weld does not say that it is a repair.
    const isPlain = set.type !== type && seen.filter((one) => one.type === set.type).length === 1
    const { type: from, field, isKeyPart, grant } = set
    const label = isPlain ? typeLabel : inOneLine([typeLabel, fieldLabel])
    return { type: from, field, label, isKeyPart, grant }
  })
}
