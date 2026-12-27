/** What the archive of a definition holds (decision 0031, "6b-2'nin tarifi", Adım 4). */
import type { ArchivedField, ArchivedPlace, JsonObject, Place } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'

export const sameAddress = (a: Place, b: Place): boolean =>
  a.length === b.length && a.every((one, i) => one === b[i])

/** In the order the archive names them. */
export const ROLE_FIELD_LISTS = ['hidden_fields', 'readonly_fields', 'visible_fields'] as const

export const archivedIn = (
  definition: JsonObject,
  type: string,
): Readonly<Record<string, ArchivedField>> =>
  (get(get(get(definition, 'record_types'), type), 'archived_fields') ?? {}) as unknown as Readonly<
    Record<string, ArchivedField>
  >

/** Everything that was taken out of the list at the address, whichever records the fields are of. */
export function takenFrom(definition: JsonObject, at: Place): readonly ArchivedPlace[] {
  const all = entries(get(definition, 'record_types')).flatMap(([type]) =>
    Object.values(archivedIn(definition, type)).flatMap(({ places }) =>
      places.filter((place) => sameAddress(place.at, at)),
    ),
  )
  // an extension can have gone with one of its fields, come back with another and gone again
  return at.at(-1) === 'extensions'
    ? all.filter(({ entry }, i) => all.findIndex((one) => one.entry === entry) === i)
    : all
}
