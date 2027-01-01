/**
 * Whether a record that is not there yet can be opened from the cell its number was typed into, and what has to be asked
 * for it (decision 0024 §10.1, §10.3, §7 S9). Only where the record is part of the number of the row, so that the row
 * cannot do without it. The window is made from the record type: what a new one cannot do without, what it gives to the
 * row that waits for it, and whose it is; nothing more. Whatever else keeps the person from opening one there, the answer is the same: no cell says that it opens.
 */
import type { AccessModel, JsonObject } from '@qualitek/definition'
import { arr, entries, get } from '@qualitek/definition/json'
import { baseOf, narrowedBy } from '../records/model/ground.ts'
import { deepClosed } from '../records/model/frozen.ts'
import type { RecordField } from '../records/model/types.ts'
import { isSeen, pathRights, saysMore, writerOf } from './cell-write.ts'
import type { Writer } from './cell-write.ts'
import { labelOf } from './column-names.ts'
import type { Label } from './column-names.ts'
import { opensOnlyOwn } from './create.ts'
import type { Known } from './field-rules.ts'
import { formParts } from './form-compile.ts'
import type { FormPart } from './form-compile.ts'
import { formField, groupsOfOne, lacksNeeded, placeOf, shownPart } from './form-definition.ts'
import type { FormDefinition, FormField, Person } from './form-definition.ts'
import { givenBy } from './given.ts'
import type { Access } from './types.ts'
import { groupColumns } from './view-columns.ts'

/** Of a record type with a number; nothing here depends on who asks. */
export interface CompiledOpening {
  readonly label: Label
  /** What may be asked, by the names of the fields: their order in a stored definition is lost. */
  readonly parts: readonly FormPart[]
}

/** By id of the record type. */
export function compileOpenings(
  definition: JsonObject,
  model: AccessModel,
): ReadonlyMap<string, CompiledOpening> {
  const partOf = formParts(definition, model)
  const openings = [...model.recordTypes].flatMap(([type]) => {
    const def = get(get(definition, 'record_types'), type)
    if (arr(get(def, 'key')).length === 0) return []
    const own = entries(get(def, 'fields')).flatMap(([name]) => partOf(type, name))
    const inGroups = entries(get(def, 'field_groups')).flatMap(([group, one]) =>
      groupColumns(definition, type, group, null, null)
        .filter(({ step }) => {
          const field = get(get(one, 'fields'), step?.path.split('.')[1] ?? '')
          return get(field, 'required') === true
        })
        .flatMap(({ path, step }) => partOf(type, path, step)),
    )
    const byPath = (a: FormPart, b: FormPart): number => (a.step.path < b.step.path ? -1 : 1)
    const parts = [...own.toSorted(byPath), ...inGroups]
    return [[type, deepClosed({ label: labelOf(def), parts })] as const]
  })
  return new Map(openings)
}

export interface Opens {
  /** The record type. */
  readonly type: string
  /** What one such record is called. */
  readonly label: Label
  /** Where the typed number goes. */
  readonly number: FormField
  /** The field for the record it stands on, which is the one the row names in the fields of `within`. */
  readonly on?: string
  /**
   * What is asked beside: what a new record cannot do without, what it gives to the row that waits for it (given.ts),
   * then whose it is. Often nothing. Of a link the person types the number.
   */
  readonly form: FormDefinition
  /**
   * The company of whoever opens records of their own company only; `locked`: they can name no other. Without it nothing
   * is said of a company: who chooses one chooses who sees the record.
   */
  readonly preset?: { readonly path: string; readonly value: string; readonly locked?: true }
}

/** What the window has a box for. */
const ASKED: ReadonlySet<string> = new Set(['text', 'long_text', 'number', 'choice', 'party'])

/** The other links of the row that say on what the new record stands. */
const groundOf = (writer: Writer, { path }: Known): readonly string[] =>
  (narrowedBy(writer.models, writer.model, path)?.by ?? []).filter((name) => isSeen(writer, name))

const isGiven = (writer: Writer, path: string): boolean =>
  isSeen(writer, path) && pathRights(writer, path).create

function presetOf({ type, create }: Writer, asked: readonly FormField[]): Opens['preset'] {
  const permits = create?.permits ?? []
  const own = permits.find(opensOnlyOwn)?.partyId ?? null
  const path = type.partyField ?? type.secondField
  if (own === null || path === undefined || !asked.some((field) => field.path === path))
    return undefined
  const isLocked = !permits.some((permit) => !opensOnlyOwn(permit) && permit.writable.has(path))
  // of the second company nothing is filled in: whoever may leave it empty is not told one
  if (type.partyField === undefined && !isLocked) return undefined
  return { path, value: own, ...(isLocked ? { locked: true } : {}) }
}

/** One other record, found by its number alone: nothing else of the new one says among which it is looked for. */
const isLookedUp = (access: Access, writer: Writer, field: RecordField | undefined): boolean =>
  field?.type === 'link' &&
  !field.many &&
  !saysMore(writer, field) &&
  narrowedBy(writer.models, writer.model, field.path) === null &&
  access.reference(field.to) !== null

type KnownLink = Extract<Known, { readonly type: 'link' }>

/** Null: from this field the person opens no record. `writer`: of the record the field is in. */
export function opensOf(access: Access, writer: Writer, field: Known): Opens | null {
  if (field.type !== 'link' || field.many || saysMore(writer, field)) return null
  if (!writer.model.key.some((part) => part.field === field.path)) return null
  return openingFrom(access, writer, field, false)
}

/** `owner`: the field that says whose the new record is, where the person is asked that. */
export type OpensForText = Opens & { readonly owner?: string }

/**
 * The same for a text of an upload that is linked on many records at once (decision 0034 §4a): from any link, for the
 * rows are there already and wait for nothing else. Not of a record that stands on another one: each row may name its
 * own. Whose it is may be part of its number here, for the window asks it.
 */
export function opensForText(access: Access, writer: Writer, field: Known): OpensForText | null {
  if (field.type !== 'link' || saysMore(writer, field)) return null
  if (baseOf(writer.models.types.get(field.to)) !== null) return null
  const opens = openingFrom(access, writer, field, true)
  if (opens === null) return null
  const owner = access.compiled.types.get(field.to)?.partyField
  const isAsked = opens.form.sections.some(({ fields }) =>
    fields.some(({ path }) => path === owner),
  )
  return owner === undefined || !isAsked ? opens : { ...opens, owner }
}

function openingFrom(
  access: Access,
  writer: Writer,
  field: KnownLink,
  isForText: boolean,
): Opens | null {
  const target = writerOf(access, writer.models, field.to)
  const compiled = access.compiled.openings.get(field.to)
  if (target === null || target.create === null || compiled === undefined) return null
  const { model, type, read, create } = target
  const base = baseOf(model)
  if (base !== null && (groundOf(writer, field).length === 0 || !isGiven(target, base.field)))
    return null
  // the number is one text; what else is in the name of the record would have to be asked as well
  const [part, ...more] = model.key.slice(base === null ? 0 : 1)
  const isWhole =
    more.length === 0 || (isForText && more.every((one) => one.field === type.partyField))
  if (part === undefined || !isWhole || model.fields.get(part.field)?.type !== 'text') return null
  const person: Person = { access, read, create, model }
  const shown = compiled.parts.flatMap((one) => shownPart(person, one))
  const alone = groupsOfOne(shown)
  const fields = shown.map((one) => formField(person, one, alone))
  const number = fields.find(({ path }) => path === part.field)
  if (number === undefined) return null
  const rest = fields.filter(({ path }) => path !== part.field && path !== base?.field)
  const parties = [type.partyField, type.secondField]
  const needed = rest.filter(({ path, rule }) => rule.required && !parties.includes(path))
  const companies = rest.filter(({ path }) => parties.includes(path))
  // nothing is given to a row that is there
  const gives = isForText ? [] : givenBy(access, writer, field.path).map(({ from }) => from)
  const given = rest.filter(
    ({ path, rule }) =>
      gives.includes(path) &&
      ![...needed, ...companies].some((one) => one.path === path) &&
      (ASKED.has(rule.type) || isLookedUp(access, target, model.fields.get(path))),
  )
  const asked = [...needed, ...given, ...companies]
  const places = [...asked, number].map(({ path, item = null }) => placeOf(path, item))
  if (![...needed, ...companies].every(({ rule }) => ASKED.has(rule.type))) return null
  if (lacksNeeded(person, new Set([...places, ...(base === null ? [] : [base.field])]), true))
    return null
  const { label } = compiled
  const preset = presetOf(target, companies)
  // where the type names no owner, somebody who opens only their own has to name their company as the second one
  const isOwner = type.partyField !== undefined || !create.permits.every(opensOnlyOwn)
  if (!isOwner && preset === undefined) return null
  // a part of the number nobody is asked for
  if (!more.every((one) => companies.some(({ path }) => path === one.field))) return null
  return {
    ...{ type: field.to, label, number },
    ...(base === null ? {} : { on: base.field }),
    form: {
      ...{ recordType: field.to, recordLabel: label, label },
      sections: asked.length === 0 ? [] : [{ fields: asked }],
      ...{ ranges: [], oneOf: [], sentence: null, lookups: [] },
    },
    ...(preset === undefined ? {} : { preset }),
  }
}
