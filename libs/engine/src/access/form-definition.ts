/**
 * What the window a record is added in is drawn from, for one person (decision 0023 §3, N10). A field is in it when the
 * person sees it and may write it in a new record. The path and the name of any other field are nowhere in it, nor is
 * that something is missing: the answer is the one a definition without the field would give. Only the sentence and the
 * comparison with other rows go as a whole: with a part missing they would say something else than the record does.
 */
import type {
  CompiledRecords,
  RecordField,
  RecordModel,
  ValueField,
} from '../records/model/types.ts'
import type { LookupMatch } from '../records/model/overlap.ts'
import type { Sentence } from '../records/model/sentence.ts'
import type { Label } from './column-names.ts'
import { opensOnlyOwn } from './create.ts'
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
}

interface Person {
  readonly access: Access
  readonly read: RecordGrant<'read'>
  readonly create: RecordGrant<'create'>
  readonly model: RecordModel
}

type Known = Exclude<RecordField, { readonly type: 'group' }>

/** The field as the record functions write it; undefined: a new record cannot have a value there. */
function modelField({ model }: Person, { step }: FormPart): Known | undefined {
  const [head = '', name = ''] = step.path.split('.')
  const field = model.fields.get(head)
  if (field?.type !== 'group') return field
  const item = field.items.get(step.item ?? '')
  return item?.active === true ? item.fields.get(name) : undefined
}

const isVisible = ({ read }: Person, path: string): boolean =>
  read.permits.some(({ visible }) => visible.has(path))

/** The engine writes it for a role that opens records of its own party only. */
const isOwnParty = ({ create, model }: Person, path: string): boolean =>
  path === model.partyField && create.permits.some(opensOnlyOwn)

/**
 * Whether a record is surely refused without it. Not when the engine fills it in, when a condition may do without it,
 * and of a file, which cannot be sent yet and only makes a warning.
 */
function isNeeded(person: Person, field: Known): boolean {
  if (!field.required || field.visibleWhen !== null || field.type === 'file') return false
  return !('preset' in field && field.preset !== null) && !isOwnParty(person, field.path)
}

/** What the type of the field allows; undefined where it says nothing. */
function limitsOf(field: ValueField): Omit<FormRule, 'type' | 'required'> {
  const said = <K extends string>(name: K, value: number | null): Partial<Record<K, number>> =>
    value === null ? {} : ({ [name]: value } as Partial<Record<K, number>>)
  switch (field.type) {
    case 'text':
    case 'long_text':
      return {
        max: field.max,
        ...(field.pattern === null ? {} : { pattern: field.pattern.source }),
        ...(field.inKey ? { inKey: true } : {}),
      }
    case 'number':
      return {
        ...said('min', field.min),
        ...said('max', field.max),
        ...said('decimals', field.decimals),
      }
    case 'range':
      return said('decimals', field.decimals)
    case 'choice':
      return field.many ? { many: true } : {}
    default:
      return {}
  }
}

function ruleOf(person: Person, field: Known, { unit, options }: FormPart): FormRule {
  const isValue = field.type !== 'link' && field.type !== 'table' && field.type !== 'closed'
  return {
    ...{ type: field.type, required: isNeeded(person, field) },
    ...(unit === undefined ? {} : { unit }),
    ...(isValue ? limitsOf(field) : {}),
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

function shownPart(person: Person, part: FormPart): readonly Shown[] {
  const { access, read, create } = person
  const { step } = part
  const field = modelField(person, part)
  if (field === undefined || field.type === 'closed') return []
  const may =
    showsSteps(access, read, [step]) &&
    create.permits.some(({ writable }) => writable.has(step.path))
  return may ? [{ part, field }] : []
}

/** `alone`: the groups of which the person has one field here, so that the item says enough. */
function formField(person: Person, { part, field }: Shown, alone: ReadonlySet<string>): FormField {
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

function groupsOfOne(all: readonly Shown[]): ReadonlySet<string> {
  const paths = [
    ...new Set(all.flatMap(({ part: { step } }) => (step.item === null ? [] : [step.path]))),
  ]
  const groups = paths.map((path) => path.split('.')[0] ?? '')
  return new Set(groups.filter((group) => groups.indexOf(group) === groups.lastIndexOf(group)))
}

/** The fields the person sees that a new record needs and the form does not ask for. */
function lacksNeeded(person: Person, asked: ReadonlySet<string>): boolean {
  const lacks = (field: Known, item: string | null): boolean =>
    isNeeded(person, field) &&
    isVisible(person, field.path) &&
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
const placeOf = (path: string, item: string | null): string =>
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
  }
}
