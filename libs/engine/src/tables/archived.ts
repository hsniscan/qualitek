/** What the archive of a definition holds (decision 0031, "6b-2'nin tarifi", Adım 4). */
import type { ArchivedField, ArchivedPlace, JsonObject, Place } from '@qualitek/definition'
import { entries, get } from '@qualitek/definition/json'
import { sameAddress } from './column-lists.ts'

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
export const takenFrom = (definition: JsonObject, at: Place): readonly ArchivedPlace[] =>
  entries(get(definition, 'record_types')).flatMap(([type]) =>
    Object.values(archivedIn(definition, type)).flatMap(({ places }) =>
      places.filter((place) => sameAddress(place.at, at)),
    ),
  )
