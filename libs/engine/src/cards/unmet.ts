/**
 * The fields of a record that say nothing on it, because the condition they are shown under does not hold (decision 0032
 * §2). Worked out from the values the person is given and from nothing else: a condition that leans on what is closed
 * to them does not hold, whatever the value, so it tells nothing about it. The condition itself is never sent.
 */
import { GROUP_ITEM } from '@qualitek/definition'
import type { AccessStep, JsonValue } from '@qualitek/definition'
import { fieldAt } from '../access/fields.ts'
import type { LinkCell, RowValues } from '../access/project.ts'
import { showsSteps } from '../access/query.ts'
import { firstMissing } from '../access/readiness.ts'
import type { CompiledField } from '../access/types.ts'
import type { Clock } from '../records/model/clock.ts'
import { evaluate, UNKNOWN } from '../records/model/evaluate.ts'
import type { Reader } from './fields.ts'
import type { CardCondition } from './types.ts'

type Read = JsonValue | undefined | typeof UNKNOWN

const isRecord = (value: unknown): value is RowValues =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** What the record says at one step; UNKNOWN: it is not among what the person is given. */
function valueAt(values: RowValues, { path, item }: AccessStep): unknown {
  const [head = '', part = ''] = path.split('.')
  if (!Object.hasOwn(values, head)) return UNKNOWN
  if (item === null) return values[head]
  const items = values[head]
  // a group nobody has written into is empty in every cell
  if (items === null) return null
  const own = isRecord(items) ? items[item] : undefined
  return isRecord(own) && Object.hasOwn(own, part) ? own[part] : UNKNOWN
}

/** The id behind the name of a person or a party. */
const idOf = (told: unknown): JsonValue | typeof UNKNOWN =>
  isRecord(told) && typeof told['id'] === 'string' ? told['id'] : UNKNOWN

function asStored(field: CompiledField | undefined, value: unknown): Read {
  if (value === UNKNOWN || field === undefined || field.kind === 'table') return UNKNOWN
  if (value === null || value === undefined) return null
  if (field.holds === undefined) return value as JsonValue
  const ids = (Array.isArray(value) ? value : [value]).map(idOf)
  return ids.some((id) => id === UNKNOWN) ? UNKNOWN : (ids as JsonValue[])
}

/** Null: one of them is not given. */
function linkedIn(value: unknown, { index }: AccessStep): LinkCell['items'] | null {
  if (!isRecord(value) || !Array.isArray(value['items'])) return null
  const cell = value as unknown as LinkCell
  if (index !== null)
    return cell.hiddenSlots?.includes(index) === true
      ? null
      : cell.items.filter(({ slot }) => slot === index)
  return cell.hasHidden || cell.hasDeleted === true ? null : cell.items
}

function readSteps(reader: Reader, values: RowValues, steps: readonly AccessStep[]): Read {
  const [step, ...rest] = steps
  if (step === undefined) return UNKNOWN
  const field = fieldAt(reader.access.compiled.types.get(step.type), step.path)
  const value = valueAt(values, step)
  if (field?.kind !== 'link') return rest.length === 0 ? asStored(field, value) : UNKNOWN
  if (value === null) return null
  const linked = linkedIn(value, step)
  if (linked === null) return UNKNOWN
  if (rest.length === 0) return linked.map(({ id }) => id)
  const all = linked.map((one) => readSteps(reader, one.values ?? {}, rest))
  return all.includes(UNKNOWN)
    ? UNKNOWN
    : (all as (JsonValue | undefined)[]).flatMap((one) => one ?? [])
}

/** The conditions of the fields this person sees on some record of the type. */
export const conditionsOf = (reader: Reader): readonly CardCondition[] =>
  (reader.access.compiled.cards.get(reader.grant.type)?.conditions ?? []).filter(({ steps }) =>
    showsSteps(reader.access, reader.grant, steps),
  )

/** The paths past a link that the conditions ask: they are read with the record. */
export const pastConditions = (reader: Reader): readonly string[] =>
  conditionsOf(reader).flatMap(({ needs, item }) =>
    [...needs.keys()]
      .map((path) => path.replace(GROUP_ITEM, item ?? ''))
      .filter((path) => (reader.access.compiled.steps(reader.grant.type, path)?.length ?? 0) > 1),
  )

/** `values`: of a record as readRecord gives them, with those past the links that `pastConditions` names. */
export function unmetOn(reader: Reader, values: RowValues, clock: Clock): readonly string[] {
  const { access, grant, runs } = reader
  return conditionsOf(reader)
    .filter(({ steps, when, item, needs }) => {
      const [step] = steps
      // one that is closed on this record says so itself, and nothing more
      if (step === undefined || valueAt(values, holderOf(step)) === UNKNOWN) return false
      const read = (asked: string): Read => {
        if (firstMissing([needs.get(asked) ?? null], runs) !== null) return UNKNOWN
        const path = item === null ? asked : asked.replace(GROUP_ITEM, item)
        // the label of an option is a text the record does not keep
        const own = access.compiled.steps(grant.type, path) ?? []
        if (path.endsWith('.label') && own.at(-1)?.path.endsWith('label') !== true) return UNKNOWN
        return readSteps(reader, values, own)
      }
      return evaluate(when, { read, clock }) !== true
    })
    .map(({ path }) => path)
}

/** Of a part of a link or a table the field it is in. */
const holderOf = (step: AccessStep): AccessStep =>
  step.item === null ? { ...step, path: step.path.split('.')[0] ?? '' } : step
