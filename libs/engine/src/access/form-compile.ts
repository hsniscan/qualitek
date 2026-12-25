/**
 * The forms records are added in (decision 0023 §3), read once per version with the rest of the access layer. Nothing
 * here depends on who asks; form-definition.ts leaves out what is closed to a person.
 *
 * A form that a step of a workflow fills in is none of them: its fields are written by sending the step (checkStep).
 */
import { GROUP_ITEM } from '@qualitek/definition'
import type { AccessModel, AccessStep, JsonObject, JsonValue } from '@qualitek/definition'
import {
  arr,
  entries,
  get,
  isObject,
  isString,
  keys,
  str,
  strings,
} from '@qualitek/definition/json'
import { deepClosed } from '../records/model/frozen.ts'
import type { Criterion, LookupMatch } from '../records/model/overlap.ts'
import { compileSentence } from '../records/model/sentence.ts'
import type { Sentence } from '../records/model/sentence.ts'
import { defOf, labelOf, stepNames, textOf } from './column-names.ts'
import type { Label } from './column-names.ts'
import { fieldAtStep } from './path-type.ts'
import { listedColumns, optionsOf } from './view-columns.ts'
import type { ListOption } from './view-columns.ts'

/** A field of a form: one of the record itself, never of a linked one. */
export interface FormPart {
  readonly step: AccessStep
  readonly label: Label
  /** Of a field of a group: the item, and the item with the field. */
  readonly inItem: { readonly item: Label; readonly full: Label } | null
  readonly help: Label | null
  readonly emptyLabel: Label | null
  readonly unit: string | undefined
  readonly options: readonly ListOption[] | null
}

/** The ends of a range the rules look records up by; `measured`: the field of the record that is compared with them. */
export interface RangeEnds {
  readonly from: string
  readonly to: string
  readonly measured: { readonly step: AccessStep; readonly label: Label } | null
}

export interface CompiledForm {
  readonly recordType: string
  readonly module: string
  readonly recordLabel: Label
  readonly label: Label
  readonly description: Label | null
  readonly sections: readonly {
    readonly label: Label
    readonly folded: boolean
    readonly parts: readonly FormPart[]
  }[]
  readonly ranges: readonly RangeEnds[]
  /** Fields of the record the rules take their values from: 'field' or 'group.field'. */
  readonly oneOf: readonly string[]
  readonly lookups: readonly LookupMatch[]
  readonly sentence: Sentence | null
}

type Maybe = JsonValue | undefined
type PartOf = (type: string, path: string, given?: AccessStep) => readonly FormPart[]

const ROW_VALUE = 'lookup.'

/** The field at a path as a window asks for it: none past a link, or where nobody knows whose the value is. */
export function formParts(definition: JsonObject, model: AccessModel): PartOf {
  const nameOf = stepNames(definition)
  const typeDef = (type: string): Maybe => get(get(definition, 'record_types'), type)

  /** The item of a group by its short name, as the sentence calls it. */
  const itemOf = ({ type, path, item }: AccessStep): Label => {
    const [group = ''] = path.split('.')
    const over = get(get(get(typeDef(type), 'field_groups'), group), 'repeat_over')
    const found = optionsOf(definition, str(over)).find(({ id }) => id === item)
    return found?.short ?? found?.label ?? {}
  }

  return (type, path, given) => {
    const steps = given === undefined ? (model.steps(type, path) ?? []) : [given]
    const [step] = steps
    // past a link, or one of its places: that is no field of this record
    if (step === undefined || steps.length > 1 || step.index !== null) return []
    const field = fieldAtStep(model, step)
    if (field === undefined || field.holds === 'unresolved') return []
    const def = defOf(definition, step)
    const { label, full } = nameOf(step)
    return [
      {
        ...{ step, label },
        inItem: step.item === null ? null : { item: itemOf(step), full },
        help: textOf(get(def, 'help')),
        emptyLabel: textOf(get(def, 'empty_label')),
        unit: field.unit,
        options: field.options === undefined ? null : optionsOf(definition, field.options),
      },
    ]
  }
}

/** By id of the record type. Of several forms of one type the first by id: the order of a stored definition is lost. */
export function compileForms(
  definition: JsonObject,
  model: AccessModel,
): ReadonlyMap<string, CompiledForm> {
  const nameOf = stepNames(definition)
  const typeDef = (type: string): Maybe => get(get(definition, 'record_types'), type)
  const partOf = formParts(definition, model)
  const ofSteps = new Set(
    entries(get(definition, 'workflows')).flatMap(([, workflow]) =>
      arr(get(workflow, 'steps')).map((step) => get(step, 'form')),
    ),
  )

  const partsOf = (type: string, view: JsonObject): readonly FormPart[] =>
    listedColumns(definition, type, view).flatMap(({ path, step }) => partOf(type, path, step))

  const sectionsOf = (type: string, view: JsonValue): CompiledForm['sections'] => {
    const own = arr(get(view, 'sections')).map((section) => ({
      label: labelOf(section),
      folded: get(section, 'folded') === true,
      parts: partsOf(type, { columns: get(section, 'fields') ?? [] }),
    }))
    const added = arr(get(view, 'extensions')).map((extension) => ({
      label: labelOf(get(get(definition, 'modules'), str(get(extension, 'module')) ?? '')),
      folded: false,
      parts: partsOf(type, { columns: get(extension, 'fields') ?? [] }),
    }))
    return [...own, ...added]
  }

  const rulesOf = (type: string): readonly JsonValue[] =>
    arr(get(definition, 'rules')).filter((rule) => get(get(rule, 'lookup'), 'table') === type)

  /** The field of the row a rule writes from: 'lookup.x', or 'lookup.{method}.x' of the group that has an x. */
  const readField = (type: string, value: Maybe): readonly string[] => {
    if (!isString(value) || !value.startsWith(ROW_VALUE)) return []
    const path = value.slice(ROW_VALUE.length)
    if (!path.startsWith(`${GROUP_ITEM}.`)) return [model.steps(type, path)?.[0]?.path ?? path]
    const name = path.slice(GROUP_ITEM.length + 1)
    const group = entries(get(typeDef(type), 'field_groups')).find(([, one]) =>
      keys(get(one, 'fields')).includes(name),
    )
    return group === undefined ? [] : [`${group[0]}.${name}`]
  }

  const rangesOf = (rule: JsonValue): readonly RangeEnds[] =>
    arr(get(get(rule, 'lookup'), 'match')).flatMap((entry) => {
      const [from, to, name] = [get(entry, 'from'), get(entry, 'to'), get(entry, 'field')]
      if (!isString(from) || !isString(to) || !isString(name)) return []
      const step = model.steps(str(get(rule, 'record_type')) ?? '', name)?.[0]
      const measured = step === undefined ? null : { step, label: nameOf(step).label }
      return [{ from, to, measured }]
    })

  const formOf = (type: string, view: JsonValue, id: string): CompiledForm => {
    const rules = rulesOf(type)
    const written = rules.flatMap((rule) => arr(get(rule, 'do')).map((action) => get(action, 'to')))
    const lookups = rules.map((rule) => lookupOf(get(rule, 'lookup')))
    const ranges = rules.flatMap(rangesOf)
    return {
      ...{ recordType: type, module: str(get(view, 'module')) ?? '' },
      ...{ recordLabel: labelOf(typeDef(type)), label: labelOf(view) },
      description: textOf(get(view, 'description')),
      sections: sectionsOf(type, view),
      ranges: ranges.filter(
        ({ from, to }, i) => ranges.findIndex((one) => one.from === from && one.to === to) === i,
      ),
      oneOf: [...new Set(written.flatMap((value) => readField(type, value)))],
      lookups: [...new Map(lookups.map((one) => [JSON.stringify(one), one])).values()],
      sentence: compileSentence(definition, id),
    }
  }

  const forms = entries(get(definition, 'views'))
    .filter(([id, view]) => isObject(view) && get(view, 'type') === 'form' && !ofSteps.has(id))
    .toSorted(([a], [b]) => (a < b ? 1 : -1))
    .flatMap(([id, view]) => {
      const type = get(view, 'record_type')
      return isString(type) && model.recordTypes.has(type)
        ? [[type, deepClosed(formOf(type, view, id))] as const]
        : []
    })
  // the last one of a type stays, which is the first by id
  return new Map(forms)
}

function lookupOf(lookup: Maybe): LookupMatch {
  const match = arr(get(lookup, 'match')).map((entry): Criterion => {
    if (isString(entry)) return { same: entry }
    const [listed, from, to] = ['in', 'from', 'to'].map((key) => get(entry, key))
    if (isString(listed)) return { in: listed }
    return { ...(isString(from) ? { from } : {}), ...(isString(to) ? { to } : {}) }
  })
  return { match, highest: get(lookup, 'prefer') === 'highest' }
}

/** Every field of the row a criterion asks. */
export const criterionFields = (criterion: Criterion): readonly string[] =>
  strings(Object.values(criterion))
