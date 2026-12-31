/**
 * The names the history of a record needs beside its changes (decision 0029 §7): a change is told of a field that need
 * not be a column of any table, and an id is no name. Only of changes the person was told of, and of nothing else: what
 * was left out must not be named by the answer either (record-history.ts gives this the page as it goes out).
 */
import type { AccessModel, AccessStep, JsonObject } from '@qualitek/definition'
import { get } from '@qualitek/definition/json'
import type { ChangePlace } from '../records/model/change-path.ts'
import { defOf, nameInField, stepNames } from './column-names.ts'
import type { Label, TableRow } from './column-names.ts'
import { fieldAtStep, typeAtEnd } from './path-type.ts'
import { optionsOf } from './view-columns.ts'
import type { ListOption } from './view-columns.ts'

/** What a change is about; `path` and `item` are those of the change. */
export interface PastField {
  readonly path: string
  readonly item?: string
  /** Of a link with places: that of the value, which says it too. */
  readonly position?: number
  /** All in one line: 'Root, Welder 2'. */
  readonly name: Label
  /** As the schema calls it. */
  readonly type: string
  readonly unit?: string
  /** One of `lists`. */
  readonly list?: string
  /** A link to several records: that one was added does not say that there was none. */
  readonly many?: true
}

export interface PastFields {
  readonly fields: readonly PastField[]
  readonly lists: Readonly<Record<string, readonly ListOption[]>>
}

/** A change that is told. */
export interface PlaceTold {
  readonly place: ChangePlace
  readonly path: string
  readonly item?: string | undefined
  /** Of a link: the places its values stand in. */
  readonly slots: readonly number[]
  /** Of a table: its row. */
  readonly row?: TableRow | undefined
}

/** For the changes of a page, of records of one type. */
export type PastNames = (type: string, told: readonly PlaceTold[]) => PastFields

export function pastFields(definition: JsonObject, model: AccessModel): PastNames {
  const nameOf = stepNames(definition)

  const nameAt = (step: AccessStep, { place, row }: PlaceTold): Label => {
    const { type } = step
    switch (place.at) {
      case 'linkPart':
      case 'cell':
      case 'row': {
        const part = place.at === 'row' ? undefined : place.part
        return nameInField(definition, { type, field: place.field, part, row })
      }
      default:
        return nameOf(step).full
    }
  }

  const fieldsOf = (type: string, told: PlaceTold): readonly PastField[] => {
    const { place, path } = told
    const step: AccessStep = { type, path, item: null, index: null }
    const field = fieldAtStep(model, step)
    // a mark of the whole record is no field
    if (!('field' in place) || field === undefined) return []
    const common = {
      ...{ path, type: typeAtEnd(path, field) },
      ...(told.item === undefined ? {} : { item: told.item }),
      ...(field.unit === undefined ? {} : { unit: field.unit }),
      ...(field.options === undefined ? {} : { list: field.options }),
    }
    if ((place.at === 'link' || place.at === 'textSlot') && field.slots)
      return told.slots.map((position) => ({
        ...{ ...common, position },
        name: nameAt({ ...step, index: position }, told),
      }))
    const item = 'groupItem' in place ? place.groupItem : null
    const isLink = place.at === 'link' || place.at === 'groupLink'
    const many = isLink && get(defOf(definition, step), 'many') === true
    const name = nameAt({ ...step, item }, told)
    return [{ ...common, name, ...(many ? { many } : {}) }]
  }

  return (type, told) => {
    const all = told.flatMap((one) => fieldsOf(type, one))
    const once = new Map(
      all.map((one) => [JSON.stringify([one.path, one.item, one.position]), one]),
    )
    const lists = new Set(all.flatMap(({ list }) => list ?? []))
    return {
      fields: [...once.values()],
      lists: Object.fromEntries([...lists].map((id) => [id, optionsOf(definition, id)])),
    }
  }
}
