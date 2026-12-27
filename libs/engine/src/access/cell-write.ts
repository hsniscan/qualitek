/**
 * Which cells of a table a person can type into, and what each takes (decision 0024 §6, §7 S1). A hint for the page:
 * whether something is written is decided when it is (checkUpdate, checkCreate, checkWrite), and of one row its `can`
 * says more. So a field that can be written on some record has one, and a field that can be on none has not.
 */
import type { AccessStep } from '@qualitek/definition'
import { narrowedBy } from '../records/model/ground.ts'
import type { CompiledRecords, RecordModel } from '../records/model/types.ts'
import { opensOnlyOwn } from './create.ts'
import { isShut, limitsOf, modelField } from './field-rules.ts'
import type { FieldLimits, Known } from './field-rules.ts'
import type { RecordGrant } from './grant.ts'
import type { Access, CompiledType } from './types.ts'
import { mayMoveSome } from './write.ts'

export interface CellWrite extends FieldLimits {
  /** As in a role's field list, and as a request names it. */
  readonly field: string
  /** Of a field of a group. */
  readonly item?: string
  /** The place in a link whose places are numbered, from 0. */
  readonly slot?: number
  /** It cannot be emptied. Not of a field a condition may do without: the server says so when it is written. */
  readonly required: boolean
  /** Only a new record takes it, or only one that is there; left out when both do. */
  readonly only?: 'create' | 'update'
  /** What is written is the id of a record. */
  readonly link?: true
  /** The links say something of their own, which no cell can take. */
  readonly through?: true
  /** The other links of the row that say which records fit this one: where one is filled in, only its own do. */
  readonly within?: readonly string[]
  /** Part of the number people know the record by. */
  readonly key?: true
  /**
   * It says whose the record is (`party_field`). Any other company of the row, as one of a column that was added, does
   * not: the page reads it here and never guesses it (decision 0031, K50).
   */
  readonly owner?: true
  /** With `owner`: with some companies in it others see the record too. */
  readonly shares?: true
  /** The day of something that was done: the page warns of one that is still to come, and it is written all the same. */
  readonly happened?: true
}

/** A person and a record type they can write in some way. */
export interface Writer {
  readonly type: CompiledType
  readonly model: RecordModel
  readonly models: CompiledRecords
  readonly read: RecordGrant<'read'>
  readonly create: RecordGrant<'create'> | null
  readonly update: RecordGrant<'update'> | null
}

/** Null: they write no record of the type, or nobody does. */
export function writerOf(access: Access, models: CompiledRecords, id: string): Writer | null {
  const [type, model] = [access.compiled.types.get(id), models.types.get(id)]
  const read = access.record(id, 'read')
  const [create, update] = [access.record(id, 'create'), access.record(id, 'update')]
  if (type === undefined || model?.ready !== true || read === null) return null
  return create === null && update === null ? null : { type, model, models, read, create, update }
}

export const isSeen = ({ read }: Writer, path: string): boolean =>
  read.permits.some(({ visible }) => visible.has(path))

/**
 * By its path in a role's field list: whether some new record takes a value there, and some that is there. Nobody
 * writes what they do not see (compile.ts).
 */
export function pathRights(
  { type, create, update }: Pick<Writer, 'type' | 'create' | 'update'>,
  path: string,
): { readonly create: boolean; readonly update: boolean } {
  // whoever opens only their own records does not choose whose they are: the engine writes it
  const choosesOwner = (permit: Parameters<typeof opensOnlyOwn>[0]): boolean =>
    path !== type.partyField || !opensOnlyOwn(permit)
  return {
    create:
      create?.permits.some((permit) => permit.writable.has(path) && choosesOwner(permit)) === true,
    update:
      update?.permits.some(
        (permit) => permit.writable.has(path) && mayMoveSome(permit, type, path),
      ) === true,
  }
}

/** A table has rows of its own. */
const isTyped = (field: Known): boolean => !isShut(field) && field.type !== 'table'

/** Of the columns' own fields only: what stands past a link is another record. */
export function cellRights(
  writer: Writer,
  steps: readonly AccessStep[],
): { readonly create: boolean; readonly update: boolean } {
  const none = { create: false, update: false }
  const [step] = steps
  if (step === undefined || steps.length !== 1) return none
  const found = modelField(writer.model, step)
  if (found === undefined || !isTyped(found.field)) return none
  // places are written one by one, never all of them as one value
  if (found.field.type === 'link' && found.field.slots !== (step.index !== null)) return none
  const rights = pathRights(writer, step.path)
  return { ...rights, create: rights.create && found.active }
}

/** The links say something the person sees, which is written beside each of them: no cell takes that. */
export const saysMore = (writer: Writer, field: Known): boolean =>
  field.type === 'link' && [...field.through.values()].some(({ path }) => isSeen(writer, path))

function ofLink(writer: Writer, field: Known): Partial<CellWrite> {
  if (field.type !== 'link') return {}
  const { model, models } = writer
  const within = narrowedBy(models, model, field.path)?.by.filter((path) => isSeen(writer, path))
  return {
    link: true,
    ...(field.many && !field.slots ? { many: true } : {}),
    ...(saysMore(writer, field) ? { through: true } : {}),
    ...(within === undefined || within.length === 0 ? {} : { within }),
  }
}

/** Undefined: nobody with these rights ever writes there. */
export function cellWrite(writer: Writer, steps: readonly AccessStep[]): CellWrite | undefined {
  const rights = cellRights(writer, steps)
  const [step] = steps
  const field = step && modelField(writer.model, step)?.field
  if (step === undefined || field === undefined || !(rights.create || rights.update))
    return undefined
  const { model, type } = writer
  const { path, item, index } = step
  return {
    field: path,
    ...(item === null ? {} : { item }),
    ...(index === null ? {} : { slot: index }),
    // of several places one may be emptied while another is filled
    required: field.required && field.visibleWhen === null && index === null,
    ...(rights.create && rights.update ? {} : { only: rights.create ? 'create' : 'update' }),
    ...limitsOf(field),
    ...ofLink(writer, field),
    ...(model.key.some((part) => part.field === path) ? { key: true } : {}),
    ...(path === type.partyField ? { owner: true } : {}),
    ...(path === type.partyField && type.sharedKinds.length > 0 ? { shares: true } : {}),
    ...(field.type === 'date' && field.happened === true ? { happened: true } : {}),
  }
}
