/** Each record of a request by itself (decision 0019 §4 step 6): may it be written, and does the request say it right. */
import type { JsonObject } from '@qualitek/definition'
import { mayApprove, seesDoubt } from '../../access/approve.ts'
import { checkCreate } from '../../access/create.ts'
import type { CreateCheck } from '../../access/create.ts'
import { notReplaced } from '../../access/replace.ts'
import { checkRecordAction, checkUpdate, writablePaths } from '../../access/write.ts'
import type { WriteCheck } from '../../access/write.ts'
import { copyOf, isApproved, withOk } from '../model/approvals.ts'
import { checkWrite } from '../model/check.ts'
import type { RecordNow } from '../model/check.ts'
import type { Clock } from '../model/clock.ts'
import { isDoubtful } from '../model/doubts.ts'
import type { LinkNow, VisibleLinks } from '../model/links.ts'
import type { OpenWrite } from '../model/settle.ts'
import type { AllRows } from '../model/tables.ts'
import { sameValue } from '../model/values.ts'
import type { RecordModel } from '../model/types.ts'
import { NOTHING_OPEN } from '../proposals/open.ts'
import type { PlaceOpen } from '../proposals/open.ts'
import { splitChange, splitNew } from '../proposals/split.ts'
import type { AskedValue, LeftValue } from '../proposals/split.ts'
import { planLinks } from './link-plan.ts'
import { refusedValues, RowRefused } from './refused.ts'
import type { RowCode } from './refused.ts'
import { ownValue } from './settled-row.ts'
import type {
  Approval,
  ChangedRow,
  DeletedRow,
  NewRow,
  RequestRow,
  RestoredRow,
} from './settled-row.ts'
import type { Standing } from './standing.ts'
import { planTables } from './table-plan.ts'
import type { RecordWriter } from './writer.ts'

/** What was taken out of a request that knows of it: neither is written with the rest of the record. */
interface TakenOut {
  /** Values that wait for a yes. */
  readonly asks?: readonly AskedValue[]
  /** Places where what waited is taken back. */
  readonly back?: readonly string[]
  /** Values that are only told. */
  readonly left?: readonly LeftValue[]
}

/** Checked as far as the request itself goes: nothing of it was compared with the database. */
export interface OpenNew extends TakenOut {
  readonly op: 'create'
  readonly id: string
  readonly model: RecordModel
  readonly open: OpenWrite
  readonly rights: Extract<CreateCheck, { readonly ok: true }>
}

export interface OpenChange extends TakenOut {
  readonly op: 'update'
  readonly id: string
  readonly model: RecordModel
  readonly open: OpenWrite
  readonly now: Standing
  readonly row: ChangedRow
  readonly rights: Extract<WriteCheck, { readonly ok: true }>
  /** `data` with what is approved, or no longer; only of a request that says so. */
  readonly judged?: JsonObject
}

/** Deleted, or brought back. */
export interface OpenAction {
  readonly op: 'delete' | 'restore'
  readonly id: string
  readonly model: RecordModel
  readonly now: Standing
}

export type OpenRow = OpenNew | OpenChange | OpenAction

const no = (id: string, code: RowCode): RowRefused => new RowRefused(id, { code })

/** What a record needs of the person's rights and of the definition before it is looked at; null: it may go on. */
function shut({ access, models }: RecordWriter, { op, id, type }: RequestRow): RowRefused | null {
  const model = models.types.get(type)
  if (model === undefined || access.record(type, 'read') === null) return no(id, 'not_found')
  const right = op === undefined ? 'create' : op === 'restore' ? 'delete' : op
  if (access.record(type, right) === null) return no(id, 'forbidden')
  return model.ready ? null : no(id, 'type_not_ready')
}

/** Those that are refused whatever the database says, and the model of the others. */
export function modelFor(writer: RecordWriter, row: RequestRow): RecordModel | RowRefused {
  const refused = shut(writer, row)
  if (refused !== null) return refused
  const model = writer.models.types.get(row.type)
  if (model === undefined) throw new Error('records: a type without a model')
  return model
}

export function openNew(
  writer: RecordWriter,
  model: RecordModel,
  row: NewRow,
  clock: Clock,
): OpenNew | RowRefused {
  const { access } = writer
  const { id, type, values, texts = {}, loads = false, gives, proposes = false } = row
  const read = access.record(type, 'read')
  const sees = (path: string): boolean =>
    read?.permits.some(({ visible }) => visible.has(path)) === true
  const checked = checkWrite({
    ...{ model, id, raw: values, texts, loads, gives },
    ...{ now: null, sees, clock },
  })
  if (!checked.ok) return refusedValues(id, checked)
  const split = proposes
    ? splitNew(access, model, { raw: values, texts }, checked.open.given)
    : null
  if (split !== null) {
    const { raw, left } = split
    const rest = { ...row, values: raw, texts: split.texts, proposes: false }
    const opened = openNew(writer, model, rest, clock)
    return opened instanceof RowRefused ? opened : { ...opened, left }
  }
  const rights = checkCreate(access, type, checked.open.asked, { loads, gives })
  if (!rights.ok) return new RowRefused(id, rights)
  return { op: 'create', id, model, open: checked.open, rights }
}

/** The record as the check of the values reads it: of its links only those the person sees. */
export function recordNow(model: RecordModel, { data, links, rows }: Standing): RecordNow {
  const named = (type: 'link' | 'table'): readonly string[] =>
    [...model.fields].filter(([, field]) => field.type === type).map(([name]) => name)
  const linksOf = (name: string): VisibleLinks =>
    new Map(
      (links ?? [])
        .filter(({ field, isSeen }) => field === name && isSeen)
        .map(({ id, target, position, through }): [string, LinkNow] => [
          id,
          { target, position, through },
        ]),
    )
  const rowsOf = (name: string): AllRows =>
    new Map((rows ?? []).filter(({ field }) => field === name).map((row) => [row.rowKey, row.data]))
  // what was not read is not given: that the request names it is then a mistake of the server and told so (check.ts)
  const each = <T>(names: readonly string[], of: (name: string) => T): Record<string, T> =>
    Object.fromEntries(names.map((name) => [name, of(name)] as const))
  return {
    data,
    visibleLinks: links === null ? {} : each(named('link'), linksOf),
    allRows: rows === null ? {} : each(named('table'), rowsOf),
  }
}

/** The paths where something stands that the request ends or makes something else of. */
function replacedBy(open: OpenWrite, { links, rows }: Standing): readonly string[] {
  const linked = planLinks(open.links, links ?? [])
  const cells = planTables(open.tables, rows ?? [])
  const other = (name: string, before: JsonObject, after: JsonObject): readonly string[] =>
    Object.entries(before).flatMap(([part, value]) =>
      sameValue(value, ownValue(after, part) ?? undefined) ? [] : [`${name}.${part}`],
    )
  return [
    ...open.replaced,
    ...[...linked.ended, ...cells.ended].map(({ field }) => field),
    ...linked.edited.flatMap(({ link, position, through }) => [
      ...(link.position === position ? [] : [link.field]),
      ...other(link.field, link.through, through),
    ]),
    ...cells.edited.flatMap(({ row, data }) => other(row.field, row.data, data)),
  ]
}

/**
 * `data` as the approval leaves it (decision 0034 §4c). In this order, so that whoever does not see the doubt is told
 * the same whether the value is approved or not.
 */
function judgedBy(
  { access, models }: RecordWriter,
  { id, type, approves: { rule, path, approved } }: ChangedRow & { readonly approves: Approval },
  { data, view: { shows }, targets: { update } }: Standing,
  clock: Clock,
): JsonObject | RowRefused {
  const doubt = (models.doubts.get(type) ?? []).find(
    (one) => one.rule === rule && one.paths.includes(path),
  )
  if (doubt === undefined || !seesDoubt(doubt, shows)) return no(id, 'doubt_gone')
  const writable = update === null ? [] : writablePaths(access, type, update)
  if (!mayApprove(access, type, doubt, { shows, writable })) return no(id, 'forbidden')
  if (!isDoubtful(doubt, { data, clock })) return no(id, 'doubt_gone')
  if (isApproved(data, doubt) === approved) return data
  return withOk(data, doubt.key, approved ? copyOf(data, doubt) : null)
}

export function openChange(
  writer: RecordWriter,
  model: RecordModel,
  row: ChangedRow,
  {
    now,
    clock,
    waiting = NOTHING_OPEN,
  }: {
    readonly now: Standing | undefined
    readonly clock: Clock
    /** By place, what the side of the person waits for on this record. */
    readonly waiting?: ReadonlyMap<string, PlaceOpen> | undefined
  },
): OpenChange | RowRefused {
  const { access } = writer
  const {
    id,
    type,
    version,
    changes,
    texts,
    loads = false,
    approves,
    proposes = false,
    clears = [],
  } = row
  if (now === undefined) return no(id, 'not_found')
  if (now.inBin) return no(id, 'record_deleted')
  if (now.version !== version) return no(id, 'version_conflict')
  const judged = approves && judgedBy(writer, { ...row, approves }, now, clock)
  if (judged instanceof RowRefused) return judged
  const sees = now.view.shows
  const checked = checkWrite({
    ...{ model, id, raw: changes, texts, loads, sees, clock },
    now: recordNow(model, now),
  })
  if (!checked.ok) return refusedValues(id, checked)
  const { open } = checked
  if (now.targets.update === null) return no(id, 'forbidden')
  const split = proposes
    ? splitChange(
        access,
        model,
        { raw: changes, texts: texts ?? {} },
        {
          // a value the person deleted is said; where a text alone stands nothing is said of what waits
          values: open.given.map((one) =>
            clears.includes(one.place) && one.stands !== null ? { ...one, isCleared: true } : one,
          ),
          ...{ target: now.targets.update, loads, open: waiting },
        },
      )
    : null
  if (split !== null) {
    // the rest is a request of its own: what it may be without them is asked anew
    const { raw, asks, back, left } = split
    const rest = { ...row, changes: raw, texts: split.texts, proposes: false }
    const opened = openChange(writer, model, rest, { now, clock })
    return opened instanceof RowRefused ? opened : { ...opened, asks, back, left }
  }
  const rights = checkUpdate(access, type, now.targets.update, open.asked, { loads })
  if (!rights.ok) return new RowRefused(id, rights)
  const stays = notReplaced(access, type, replacedBy(open, now))
  if (stays !== null) return new RowRefused(id, stays)
  return { op: 'update', id, model, open, now, row, rights, ...(judged && { judged }) }
}

export function openAction(
  { access }: RecordWriter,
  model: RecordModel,
  row: DeletedRow | RestoredRow,
  now: Standing | undefined,
): OpenAction | RowRefused {
  const { op, id, type } = row
  if (now === undefined) return no(id, 'not_found')
  if (op === 'delete' && now.inBin) return no(id, 'record_deleted')
  if (op === 'restore' && !now.inBin) return no(id, 'not_deleted')
  if (now.targets.delete === null) return no(id, 'forbidden')
  const rights = checkRecordAction(access, type, 'delete', now.targets.delete)
  if (!rights.ok) return new RowRefused(id, rights)
  if (op === 'delete' && now.version !== row.version) return no(id, 'version_conflict')
  return { op, id, model, now }
}
