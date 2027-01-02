/** What a company can be to a project, as the schema lists it. */
import type { PartyKindList } from './generated/definition-types.ts'
import { definitionSchema } from './generated/schemas.ts'
import { get, strings } from './json/value.ts'

export type PartyKind = PartyKindList[number]

const list = get(get(definitionSchema, '$defs'), 'party_kind_list')
/** In the order of the schema. The types are generated from the same list. */
export const PARTY_KINDS = strings(get(get(list, 'items'), 'enum')) as readonly PartyKind[]
