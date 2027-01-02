/**
 * What the places of an answer are called, for a page that has no column for them: a table shows some fields of its
 * records and a value may wait for any. Only of places the person was told of in the same answer, so that no field, no
 * type and no option is named that is closed to them (access/past-fields.ts, as the history of a record).
 */
import type { PastFields } from '../../access/past-fields.ts'
import type { ProposalNames, ProposalReader } from './types.ts'

export function namesOf(
  { access }: ProposalReader,
  type: string,
  /** Place -> the path of a role's field list (pathsOf). */
  pathOf: ReadonlyMap<string, string>,
  places: readonly string[],
): ProposalNames {
  const named = [...new Set(places)].map((place): readonly [string, PastFields] => {
    const path = pathOf.get(place) ?? place
    const [field = '', part] = path.split('.')
    const [item = ''] = place.split('.')
    const told =
      part === undefined
        ? ({ place: { at: 'field', field }, path, slots: [] } as const)
        : ({ place: { at: 'group', field, groupItem: item, part }, path, item, slots: [] } as const)
    return [place, access.compiled.past(type, [told])]
  })
  return {
    fields: Object.fromEntries(
      named.flatMap(([place, { fields }]) =>
        fields.map(({ name, type: kind, unit, list }) => [
          place,
          {
            ...{ name, type: kind },
            ...(unit === undefined ? {} : { unit }),
            ...(list === undefined ? {} : { list }),
          },
        ]),
      ),
    ),
    lists: Object.assign({}, ...named.map(([, { lists }]) => lists)) as ProposalNames['lists'],
  }
}
