/**
 * What a record is called in an answer (decision 0019 §3 "Gösterim"): its key as people read it, the short name a link
 * shows, and the keys it had before. The only place that makes the short name.
 */
import type { OtherPerson } from '../../access/actor.ts'
import { BETWEEN, keyParts, shortKey, showKey } from '../model/key.ts'
import type { RecordModel } from '../model/types.ts'
import type { PartyName } from './parties.ts'

/** The parties the keys name, by their keys. */
export type KeyParties = ReadonlyMap<string, PartyName>

/** Stands for a party nobody knows any more; there is none, since no party is ever deleted. */
const UNKNOWN_PARTY = '?'

/** The keys of the parties a stored key names. */
export const partiesInKey = (key: string): readonly string[] =>
  keyParts(key).flatMap((part) => ('party' in part ? [part.party] : []))

/** Null: records of the type have no name of their own, and the id that stands in the column is none. */
export function shownKey(
  model: RecordModel | undefined,
  key: string,
  parties: KeyParties,
): string | null {
  if (model === undefined || model.key.length === 0) return null
  return showKey(key, (party) => parties.get(party)?.name ?? UNKNOWN_PARTY)
}

/**
 * What the cell of a link says. `beside`: the stored keys of the records that stand alone in the other links of the
 * same row: "SP01" beside "ISO-1", and not "ISO-1 / SP01".
 */
export const linkLabel = (
  model: RecordModel | undefined,
  key: string,
  beside: readonly string[],
  parties: KeyParties,
): string | null => shownKey(model, shortKey(key, beside), parties)

/** The numbers in a key without the companies: what of 'WPS-001 / Örnek İnşaat' one types who knows only the number. */
export const bareName = (key: string): string =>
  keyParts(key)
    .flatMap((part) => ('text' in part && part.text !== '' ? [part.text] : []))
    .join(BETWEEN)

/**
 * A part of an earlier key. Of another company somebody of one company is told only that it was one: the owner of a
 * document may have been put right since. The words for it are the page's own, in its language.
 */
export type OldKeyPart = string | OtherPerson
export type OldKey = readonly OldKeyPart[]

const OTHER: OtherPerson = Object.freeze({ other: true })

/** `isTold`: whether the reader is told of the party. The parts that say something, in their order. */
export const shownOldKey = (
  key: string,
  parties: KeyParties,
  isTold: (partyId: string) => boolean,
): OldKey =>
  keyParts(key).flatMap((part): readonly OldKeyPart[] => {
    if ('text' in part) return part.text === '' ? [] : [part.text]
    const party = parties.get(part.party)
    return [party !== undefined && isTold(party.id) ? party.name : OTHER]
  })
