/**
 * What the window a record is added in is drawn from, for one person (decision 0023 §3, N10). A field is in it when the
 * person sees it and may write it in a new record. The path and the name of any other field are nowhere in it, nor is
 * that something is missing: the answer is the one a definition without the field would give. Only the sentence and the
 * comparison with other rows go as a whole: with a part missing they would say something else than the record does.
 */
import type { CompiledRecords, RecordModel } from '../records/model/types.ts'
import type { LookupMatch } from '../records/model/overlap.ts'
import type { Sentence } from '../records/model/sentence.ts'
import type { Label } from './column-names.ts'
import { engineWrites, isNeeded, limitsOf, modelField } from './field-rules.ts'
import type { Known } from './field-rules.ts'
import { criterionFields } from './form-compile.ts'
import type { CompiledForm, FormPart } from './form-compile.ts'
import type { RecordGrant } from './grant.ts'
import { showsSteps } from './query.ts'
import type { Access } from './types.ts'

export interface FormOption {
  readonly id: string
  readonly label: Label
  readonly short?: Label
  /** False: it can no longer be chosen. */
  readonly active: boolean
}

export interface FormRule {
  /** As the definition calls it. */
  readonly type: string
  readonly required: boolean
  readonly unit?: string
  readonly many?: boolean
  readonly decimals?: number
  /** Of a number. */
  readonly min?: number
  /** Of a number; of a text its length. */
  readonly max?: number
  readonly pattern?: string
  readonly inKey?: boolean
  readonly options?: readonly FormOption[]
}

export interface FormField {
  /** 'field', or 'group.field' with the item it is of: as a refusal names it. */
  readonly path: string
  readonly item?: string
  readonly label: Label
  readonly help?: Label
  /** What leaving it empty says ("All"). */
  readonly emptyLabel?: Label
  readonly rule: FormRule
}

export interface FormSection {
  readonly label?: Label
  /** Few records need it: closed until it is asked for. */
  readonly folded?: true
  readonly fields: readonly FormField[]
}

export interface FormRange {
  readonly label: Label
  readonly from: string
  readonly to: string
}

export interface FormDefinition {
  readonly recordType: string
  /** What one such record is called. */
  readonly recordLabel: Label
  readonly label: Label
  readonly description?: Label
  readonly sections: readonly FormSection[]
  readonly ranges: readonly FormRange[]
  /** Of these values one is needed; empty: no rule reads such a record. */
  readonly oneOf: readonly string[]
  readonly sentence: Sentence | null
  /** How rules look such records up: two of them can fit one record (canFitOne). */
  readonly lookups: readonly LookupMatch[]
  /**
   * Of a record that is there: fields of the form this person sees and the window has no place for, as one they may not
   * write in a new record and one of an item that is out of use. Left out where there is none.
   */
  readonly elsewhere?: readonly FormSpot[]
}

export interface FormSpot {
  readonly path: string
  readonly item?: string
}

export interface Person {
  readonly access: Access
  readonly read: RecordGrant<'read'>
  readonly create: RecordGrant<'create'>
  readonly model: RecordModel
}

const isVisible = ({ read }: Person, path: string): boolean =>
  read.permits.some(({ visible }) => visible.has(path))

function ruleOf({ model, create }: Person, field: Known, { unit, options }: FormPart): FormRule {
  return {
    ...{ type: field.type, required: isNeeded(model, create, field) },
    ...(unit === undefined ? {} : { unit }),
    ...limitsOf(field),
    ...('inKey' in field && field.inKey ? { inKey: true } : {}),
    ...(options === null
      ? {}
      : {
          options: options.map(({ id, label, short, active }) => ({
            ...{ id, label, active },
            ...(short === undefined ? {} : { short }),
          })),
        }),
  }
}

interface Shown {
  readonly part: FormPart
  readonly field: Known
}

export function shownPart(person: Person, part: FormPart): readonly Shown[] {
  const { access, read, create, model } = person
  const { step } = part
  const { field, active = false } = modelField(model, step) ?? {}
  // in an item that is out of use a new record cannot have a value
  if (field === undefined || !active || engineWrites(field)) return []
  const may =
    showsSteps(access, read, [step]) &&
    create.permits.some(({ writable }) => writable.has(step.path))
  return may ? [{ part, field }] : []
}

/** What the program works out itself is none of them: nobody could say that it stays as it is. */
function elsewherePart(person: Person, part: FormPart): readonly FormSpot[] {
  const { access, read, model } = person
  const { step } = part
  const { field } = modelField(model, step) ?? {}
  if (field === undefined || engineWrites(field) || shownPart(person, part).length > 0) return []
  if (!showsSteps(access, read, [step])) return []
  return [{ path: step.path, ...(step.item === null ? {} : { item: step.item }) }]
}

/** `alone`: the groups of which the person has one field here, so that the item says enough. */
export function formField(
  person: Person,
  { part, field }: Shown,
  alone: ReadonlySet<string>,
): FormField {
  const { step, label, inItem, help, emptyLabel } = part
  const [group = ''] = step.path.split('.')
  const inGroup = alone.has(group) ? inItem?.item : inItem?.full
  return {
    path: step.path,
    ...(step.item === null ? {} : { item: step.item }),
    label: inGroup ?? label,
    ...(help === null ? {} : { help }),
    ...(emptyLabel === null ? {} : { emptyLabel }),
    rule: ruleOf(person, field, part),
  }
}

export function groupsOfOne(all: readonly Shown[]): ReadonlySet<string> {
  const paths = [
    ...new Set(all.flatMap(({ part: { step } }) => (step.item === null ? [] : [step.path]))),
  ]
  const groups = paths.map((path) => path.split('.')[0] ?? '')
  return new Set(groups.filter((group) => groups.indexOf(group) === groups.lastIndexOf(group)))
}

/**
 * Whether a new record needs a field that is not among those asked for (`placeOf`): one the person sees, or `ofAll` any.
 */
export function lacksNeeded(person: Person, asked: ReadonlySet<string>, ofAll = false): boolean {
  const lacks = (field: Known, item: string | null): boolean =>
    isNeeded(person.model, person.create, field) &&
    (ofAll || isVisible(person, field.path)) &&
    !asked.has(placeOf(field.path, item))
  return [...person.model.fields.values()].some((field) =>
    field.type === 'group'
      ? [...field.items].some(
          ([item, { active, fields }]) =>
            active && [...fields.values()].some((part) => lacks(part, item)),
        )
      : lacks(field, null),
  )
}
export const placeOf = (path: string, item: string | null): string =>
  item === null ? path : `${path}[${item}]`

/** What is measured is a field of another kind of record: who does not see it is told the name of the lower end. */
function rangesOf(
  { access }: Person,
  { ranges }: CompiledForm,
  fields: readonly FormField[],
): readonly FormRange[] {
  return ranges.flatMap(({ from, to, measured }) => {
    const [low, high] = [from, to].map((path) => fields.find((field) => field.path === path))
    if (low === undefined || high === undefined) return []
    const grant = measured && access.record(measured.step.type, 'read')
    const isOpen = grant !== null && measured !== null && showsSteps(access, grant, [measured.step])
    return [{ label: isOpen ? measured.label : low.label, from, to }]
  })
}

/**
 * Null: no record of the type can be added in a window: it has no form, the person may not open one, or the form does
 * not ask for all that a new record needs. A needed field the person does not see is no reason: it is told by saving.
 */
export function formDefinition(
  access: Access,
  { types }: CompiledRecords,
  type: string,
): FormDefinition | null {
  const [form, model] = [access.compiled.forms.get(type), types.get(type)]
  const [read, create] = [access.record(type, 'read'), access.record(type, 'create')]
  if (form === undefined || model?.ready !== true || read === null || create === null) return null
  if (!access.modules.has(form.module)) return null
  const person: Person = { access, read, create, model }
  const shown = form.sections.map(({ parts }) => parts.flatMap((part) => shownPart(person, part)))
  const alone = groupsOfOne(shown.flat())
  const sections = form.sections.flatMap(({ label, folded }, index): readonly FormSection[] => {
    const fields = (shown[index] ?? []).map((one) => formField(person, one, alone))
    if (fields.length === 0) return []
    const named = Object.keys(label).length === 0 ? {} : { label }
    return [{ ...named, ...(folded ? { folded } : {}), fields }]
  })
  const fields = sections.flatMap((section) => section.fields)
  const places = new Set(fields.map(({ path, item = null }) => placeOf(path, item)))
  if (fields.length === 0 || lacksNeeded(person, places)) return null
  const paths = new Set(fields.map(({ path }) => path))
  const { recordType, recordLabel, label, description, oneOf, lookups, sentence } = form
  const elsewhere = form.sections.flatMap(({ parts }) =>
    parts.flatMap((part) => elsewherePart(person, part)),
  )
  return {
    ...{ recordType, recordLabel, label },
    ...(description === null ? {} : { description }),
    sections,
    ranges: rangesOf(person, form, fields),
    oneOf: oneOf.filter((path) => paths.has(path)),
    sentence: sentence?.paths.every((path) => paths.has(path)) === true ? sentence : null,
    lookups: lookups.filter(({ match }) =>
      match.flatMap(criterionFields).every((path) => paths.has(path)),
    ),
    ...(elsewhere.length === 0 ? {} : { elsewhere }),
  }
}
