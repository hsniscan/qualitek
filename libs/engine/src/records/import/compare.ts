/**
 * What the rows of a file are beside the records that stand (decision 0034 §3): new, the same, different, in the bin or
 * not to be written. Only reads, and nothing it says binds the write. A record the person does not see is answered like
 * one that is not there, in every list of the answer.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { isObject } from '@qualitek/definition/json'
import type { ScopedDb } from '@qualitek/db/query'
import { actorFor } from '../../access/actor.ts'
import { checkCreate } from '../../access/create.ts'
import type { RecordGrant } from '../../access/grant.ts'
import { seesOtherParties, tellActors } from '../../access/people-of-records.ts'
import { Told } from '../../access/told.ts'
import { maySayMore } from '../model/cell-parts.ts'
import { checkWrite } from '../model/check.ts'
import { clockAt } from '../model/clock.ts'
import type { Clock } from '../model/clock.ts'
import type { FieldError } from '../model/errors.ts'
import { ownField } from '../model/paths.ts'
import type { Answers } from '../model/settle.ts'
import { isOpenList, textPlace, textsOf } from '../model/texts.ts'
import { partsLeft } from '../read/text-left.ts'
import type { RecordModel } from '../model/types.ts'
import { isEmpty } from '../model/values.ts'
import { NOTHING_OPEN, openProposals } from '../proposals/open.ts'
import type { OpenProposals, PlaceOpen } from '../proposals/open.ts'
import { onlyAsksOnNew } from '../proposals/split.ts'
import { clockOf } from '../read/clock.ts'
import { readStanding } from '../write/standing.ts'
import type { Standing } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import { common, refused, whose } from './compare-answer.ts'
import type { Pointed } from './compare-answer.ts'
import { compareCells, groupHas, saidBy, seesPath, storedAt } from './compare-cells.ts'
import { doubtsOfRow } from './compare-doubts.ts'
import { changesAfter } from './compare-after.ts'
import type { After, Became } from './compare-after.ts'
import { foldOf, hadNumber, haveNumber, inBin, numberOf } from './compare-numbers.ts'
import type { Numbered, NotNumbered } from './compare-numbers.ts'
import { plansOf, settleOwn } from './compare-moved.ts'
import type { Looked } from './compare-moved.ts'
import { readOwn, takenOut, touchedOnly } from './compare-own.ts'
import type { OpenMark } from './compare-own.ts'
import { findLinks } from './compare-rows.ts'
import type { AskedRow, FileRow } from './compare-rows.ts'
import { changedSince } from './compare-since.ts'
import type { Since } from './compare-since.ts'
import { findSimilar } from './compare-similar.ts'
import type {
  ChangedCell,
  CompareAnswer,
  CompareRequest,
  CompareResponse,
  ImportFieldError,
  ImportingAccess,
  ImportRowCode,
  MayReplace,
  Waited,
} from './contract.ts'
import { entryOf, numbersBrought } from './entry.ts'
import { uploadsOf } from './file-uploads.ts'
import type { FileUploads } from './file-uploads.ts'
import type { Entry } from './entry.ts'

/** What the other parts of the upload say (contract.ts). */
export interface CompareParts {
  readonly importingAccess: ImportingAccess
  readonly mayReplace: MayReplace
  /** The operation of an upload of this person into the type; null: none yet; undefined: there is no such upload. */
  readonly operationOf: (
    tx: ScopedDb,
    writer: Pick<RecordWriter, 'at' | 'userId'>,
    asked: { readonly runId: string; readonly type: string },
  ) => Promise<string | null | undefined>
  /** Opens the marks of a file that was taken out of the type (decision 0035 §4). */
  readonly openMark: OpenMark
}
export interface CompareAsked {
  readonly type: string
  readonly file: CompareRequest
}
export type Compared =
  | ({ readonly ok: true } & CompareResponse)
  | { readonly ok: false; readonly code: 'not_found' | 'forbidden' | 'invalid_request' }

const isStandIn = (asked: CompareRequest['standIn'], { standIn }: Entry): boolean => {
  const all = Object.entries(asked)
  return (
    all.length === 0 ||
    (all.length === Object.keys(standIn).length &&
      all.every(([holder, by]) => Object.hasOwn(standIn, holder) && standIn[holder] === by))
  )
}

/** The row as a request to open a record says it. */
function rawOf(model: RecordModel, values: ReadonlyMap<string, JsonValue>): JsonObject {
  const raw: Record<string, JsonValue> = {}
  for (const [path, value] of values) {
    const found = ownField(model, path)
    if (found === null) continue
    const { field, item, index } = found
    const name = index === null ? path : path.slice(0, path.indexOf('['))
    if (item !== null) {
      const group = groupHas(model, item) ?? ''
      const items = isObject(raw[group]) ? raw[group] : {}
      const parts = isObject(items[item]) ? items[item] : {}
      raw[group] = { ...items, [item]: { ...parts, [path.slice(item.length + 1)]: value } }
    } else if (field.type !== 'link') raw[name] = value
    else if (!field.many) raw[name] = { id: value }
    else if (field.slots && index !== null) {
      const before = isObject(raw[name]) ? (raw[name]['set'] as readonly JsonValue[]) : []
      raw[name] = { set: [...before, { slot: index, id: value }] }
    } else raw[name] = { add: [value].flat().map((id) => ({ id })) }
  }
  return raw
}

const NO_RUNS: ReadonlySet<string> = new Set()

/** What the rows point at was looked for before, and is answered on its own. */
const yes = (): boolean => true
const YES: Answers = {
  ...{ party: yes, user: yes, link: yes, stands: yes, max: yes, once: yes, kept: yes },
}

/** A row that is no record yet; `code` null: it may be opened. */
export function checkNew(
  { access }: RecordWriter,
  model: RecordModel,
  row: FileRow,
  clock: Clock,
  /** Numbers the file brings (numbersBrought); left out: none. */
  gives?: ReadonlySet<string>,
  /** What the person could only ask for is left out and told (splitNew). */
  proposes = false,
): {
  readonly leftOut?: readonly string[]
  readonly code: ImportRowCode | null
  readonly fields: readonly ImportFieldError[]
  readonly texts: Readonly<Record<string, string>>
  readonly kept: CompareAnswer['kept']
  /** Whose it becomes, where the rights say it and the row does not. */
  readonly owner: string | null
} {
  const sees = (path: string): boolean => seesPath(access, model.id, path)
  const values = new Map<string, JsonValue>()
  const texts: Record<string, string> = {}
  const kept: { path: string; text: string }[] = []
  const wrong: ImportFieldError[] = []
  const leftOut: string[] = []
  for (const [path, cell] of row.cells) {
    const found = ownField(model, path)
    if (found === null || !sees(found.field.path)) {
      wrong.push({ path, code: 'unknown_field' })
      continue
    }
    const said = saidBy(model, row, path, cell, undefined)
    if (proposes && onlyAsksOnNew(access, model.id, found.field.path) && said.is !== 'wrong') {
      if (said.is !== 'empty') leftOut.push(path)
      continue
    }
    if (said.is === 'value') values.set(path, said.value)
    else if (said.is === 'wrong') wrong.push(said.error)
    else if (said.is === 'text' && said.keep === null) kept.push({ path, text: said.text })
    else if (said.is === 'text' && said.keep !== null) texts[path] = said.keep
  }
  if (wrong.length > 0)
    return { code: 'validation_failed', fields: wrong, texts, kept, owner: null }
  // a text that does not fit fills its field, and so does what is still to be chosen
  const filled = new Set(
    [...Object.keys(texts), ...row.many.keys()].flatMap((path) => {
      const place = textPlace(model, path)
      return place === null ? [] : [`${place.path} ${place.item ?? ''}`, `${place.path} `]
    }),
  )
  const id = '00000000-0000-4000-8000-000000000000'
  const checked = checkWrite({
    model,
    id,
    raw: rawOf(model, values),
    loads: true,
    gives,
    now: null,
    sees,
    clock,
  })
  const refusedFor = (errors: readonly FieldError[]): ReturnType<typeof checkNew> | null => {
    const fields = errors
      .filter(({ code, path, item }) => code !== 'required' || !filled.has(`${path} ${item ?? ''}`))
      .map(({ path, code }) => ({ path, code }))
    if (fields.length === 0) return null
    const isOnlyEmpty = fields.every(({ code }) => code === 'required')
    return {
      code: isOnlyEmpty ? 'required' : 'validation_failed',
      fields,
      texts,
      kept,
      owner: null,
    }
  }
  const early = checked.ok ? null : refusedFor(checked.errors)
  if (early !== null) return early
  const asked = Object.fromEntries(
    [...values, ...Object.keys(texts).map((path) => [path, null] as const)].map(([path, value]) => [
      ownField(model, path)?.field.path ?? path,
      value,
    ]),
  )
  const rights = checkCreate(access, model.id, asked, { loads: true, gives })
  if (rights.ok) {
    // Whose it is, is only known now: the writer gives a record a company where the rights are for one alone.
    const settled = checked.ok ? checked.open.settled({ rights, answers: YES }) : null
    const late = settled === null || settled.ok ? null : refusedFor(settled.errors)
    const told = { texts, kept, owner: rights.owner, ...(leftOut.length > 0 && { leftOut }) }
    return late ?? { code: null, fields: [], ...told }
  }
  if (!('fields' in rights)) return { code: 'no_create', fields: [], texts, kept, owner: null }
  const fields = rights.fields.map(({ path, code }) => ({ path, code }))
  return { code: 'validation_failed', fields, texts, kept, owner: null }
}

/** Whether anything stands at the place that the person is told of, a text that does not fit too. */
function hasAt(model: RecordModel, { data, links }: Standing, path: string): boolean {
  const found = ownField(model, path)
  if (found === null) return false
  const { field, index } = found
  if (textsOf(data)[path] !== undefined) return true
  if (field.type !== 'link') return !isEmpty(storedAt(model, data, path, found))
  return (links ?? []).some(
    (link) =>
      link.isSeen && link.field === field.path && (index === null || link.position === index),
  )
}

function answerThere(
  writer: RecordWriter,
  { row, number, by, own, fromFile, kept: numbers }: Pointed,
  now: { readonly model: RecordModel; readonly standing: Standing | undefined },
  { mayReplace }: CompareParts,
  {
    since,
    after,
    file,
    clock,
    left,
    open,
    runs,
    askerOf,
  }: {
    readonly since: Since
    readonly after: After
    readonly file: After | null
    readonly clock: Clock
    readonly left: ReadonlyMap<string, readonly string[]>
    readonly open: ReadonlyMap<string, PlaceOpen> | null
    /** Uploads of the same file. */
    readonly runs: ReadonlySet<string>
    readonly askerOf: (waits: PlaceOpen) => Waited['by']
  },
): CompareAnswer {
  const { model, standing } = now
  if (standing === undefined || standing.inBin) return refused(row, 'not_found')
  const beside = {
    model,
    standing,
    mayReplace,
    byNumber: by === 'number' || by === 'mark',
    left,
    open,
    askerOf,
  }
  const found = compareCells(writer, row, beside)
  const { cells, kept, texts, wrong, isShut, stands, waits } = found
  // a cell nobody has touched takes back nothing that waits, but for what the file itself has asked for
  const isOfFile = (path: string): boolean => {
    const runId = open?.get(path)?.runId ?? null
    return runId !== null && runs.has(runId)
  }
  const withdraws = found.withdraws.filter(
    ({ path }) => own?.again.has(path) !== true || isOfFile(path),
  )
  if (wrong.length > 0) return refused(row, 'validation_failed', wrong)
  if (isShut) return refused(row, 'closed')
  // what came along with a copy and is not the person's to write was not written the first time either
  const isMeant = (path: string): boolean =>
    fromFile === undefined || (fromFile.touched.has(path) && !fromFile.again.has(path))
  const locked = found.locked.filter(isMeant)
  const { id, version, key } = standing
  const thenAt = (path: string): readonly string[] => {
    if (own !== undefined)
      return [...after.pointedTo(standing, own.seq, path), ...after.linked(id, path)]
    return fromFile !== undefined ? (file?.linked(id, path) ?? []) : []
  }
  const stays = (fromFile?.empty ?? []).filter(
    (path) =>
      file?.wrote(id, 0n, path) === true &&
      standing.view.shows(ownField(model, path)?.field.path ?? path) &&
      hasAt(model, standing, path),
  )
  const told = {
    ...{ ...common(row), texts, kept: [...kept, ...(numbers ?? [])], id, version, key },
    doubts: doubtsOfRow(writer, model, row, clock, { standing, cells }),
    ...whose(model, standing.view.shows, (field) => standing.data[field]),
    ...takenOut(model, row, standing, thenAt),
    ...(fromFile === undefined ? {} : { fromFile: { stays } }),
  }
  const inKey = new Set(model.key.map(({ field }) => field))
  const sinceOf = (
    path: string,
  ): Pick<ChangedCell, 'changedSince' | 'sinceUnknown' | 'isAgain'> => {
    if (row.touched === undefined && file === null) return { changedSince: since(id, path) }
    // of another record than that of the mark the file has shown nothing
    const became = ((): Became => {
      if (own !== undefined) return after.became(id, own.seq, path)
      if (fromFile === undefined && row.touched !== undefined) return 'unknown'
      // a row without a mark: the record is known to the file from where it wrote it
      const isOfFile = file?.opened(id) === true || file?.wrote(id, 0n, path) === true
      return isOfFile ? file.became(id, 0n, path) : 'same'
    })()
    if (became === 'unknown') return { changedSince: true, sinceUnknown: true }
    if (became === 'changed') return { changedSince: true }
    const isAgain = own?.again.has(path) === true || (own?.isNumberAgain && inKey.has(path))
    return isAgain === true ? { changedSince: true, isAgain: true } : { changedSince: false }
  }
  const untold = [cells, locked, stands, waits, withdraws].every(({ length }) => length === 0)
  if (untold && row.many.size === 0) return { ...told, is: 'same' }
  return {
    ...{ ...told, is: 'differs', locked },
    formerKey: by === 'former' ? (number?.key ?? null) : null,
    cells: cells.map((cell) => ({ ...cell, ...sinceOf(cell.path) })),
    ...(open === null ? {} : { stands, waits, withdraws }),
  }
}

export async function compareRows(
  tx: ScopedDb,
  whole: RecordWriter,
  { type, file }: CompareAsked,
  parts: CompareParts,
): Promise<Compared> {
  const writer = { ...whole, access: parts.importingAccess(whole.access, type) }
  const { access, models } = writer
  const [grant, model] = [access.record(type, 'read'), models.types.get(type)]
  if (grant === null || model === undefined) return { ok: false, code: 'not_found' }
  if (access.record(type, 'import') === null) return { ok: false, code: 'forbidden' }
  const entry = await entryOf(tx, writer, type, file.importId)
  if (entry === null || !isStandIn(file.standIn, entry) || !model.ready)
    return { ok: false, code: 'invalid_request' }
  const { runId } = file
  const operation = runId === null ? null : await parts.operationOf(tx, writer, { runId, type })
  if (operation === undefined) return { ok: false, code: 'not_found' }

  const { openMark } = parts
  const source = file.fileSource ?? null
  const uploads = await uploadsOf(tx, writer.at, { type, operation, source })
  const own = await readOwn(tx, writer, model, file.rows, { openMark, uploads })
  const plans = await plansOf(tx, writer, grant, model, file.rows, own)
  const asked = {
    ...file,
    rows: plans.flatMap(({ change, shown }) => [change, shown].flatMap((one) => one ?? [])),
  }
  const found = await findLinks(tx, writer, grant, model, asked, entry.standIn)
  const looked = found.rows.values()
  const next = (one: AskedRow | null): FileRow | null =>
    one === null ? null : (looked.next().value ?? null)
  const rows = plans.map(({ change, shown, own }): Looked => ({
    own,
    change: next(change),
    shown: next(shown),
  }))

  const answers = new Map<FileRow, CompareAnswer>()
  const numbered: { row: FileRow; number: Numbered }[] = []
  const unnumbered = (row: FileRow, { code, fields }: NotNumbered): CompareAnswer => {
    const isParty = fields.some(({ code }) => code === 'party_unknown')
    return refused(row, isParty ? 'party_unknown' : code, fields)
  }
  for (const { own, shown: row } of rows) {
    if (own !== null || row === null) continue
    const number = numberOf(writer, model, row, found)
    if ('key' in number) numbered.push({ row, number })
    else answers.set(row, unnumbered(row, number))
  }
  const mayOpen = !entry.isUpdate && access.record(type, 'create') !== null
  const beside = { model, mayOpen, found, mayReplace: parts.mayReplace, unnumbered, uploads }
  const settled = await settleOwn(tx, writer, grant, rows, beside)
  for (const [row, answer] of settled.answers) answers.set(row, answer)
  numbered.push(...settled.opened)
  const among = numbered.filter(({ row }) => !settled.opened.some((one) => one.row === row))
  const pointed = [...settled.pointed, ...(await point(tx, writer, grant, among))]
  const clock = (await clockOf(tx, writer)) ?? clockAt(new Date(), 'UTC')
  await answerPointed(tx, writer, {
    ...{ model, pointed, operation, parts, answers, clock, after: own.after },
    uploads: source === null ? null : uploads,
    proposes: file.proposes === true,
  })

  const fresh = numbered.filter(({ row }) => !answers.has(row))
  const near = { model, standIn: entry.standIn, mayReplace: parts.mayReplace, found, operation }
  const gives = numbersBrought(model, entry)
  const similar = await findSimilar(tx, writer, near, mayOpen ? fresh : [])
  const binned = await inBin(
    tx,
    writer,
    grant,
    mayOpen ? fresh.map(({ number }) => foldOf(number)) : [],
  )
  for (const { row, number } of fresh) {
    const fresh = checkNew(writer, model, row, clock, gives, file.proposes)
    const { code, fields, texts, kept, owner, leftOut } = fresh
    const doubts = doubtsOfRow(writer, model, row, clock, null)
    const told = { ...common(row), texts, kept, doubts }
    const sees = (path: string): boolean => seesPath(access, model.id, path)
    const party = whose(model, sees, (field) => row.links.get(field) ?? owner)
    const near = similar.get(row) ?? []
    const key = binned.get(foldOf(number))
    if (!mayOpen) answers.set(row, refused(row, 'no_create'))
    // what is only missing in a new one does not keep the person from choosing the one that is there
    else if (code !== null && near.length === 0)
      answers.set(row, { ...told, is: 'refused', code, fields })
    else if (key !== undefined && near.length === 0)
      answers.set(row, { ...told, ...party, is: 'binned', key })
    else {
      const more = leftOut === undefined ? {} : { leftOut }
      answers.set(row, { ...told, ...party, is: 'new', similar: near, ...more })
    }
  }
  return {
    ok: true,
    rows: rows.map(({ own, change, shown }) => {
      const answer = [shown, change].flatMap((row) => (row && answers.get(row)) ?? [])[0]
      if (answer === undefined) throw new Error('import: a row without an answer')
      const isLost = own === null && shown?.touched !== undefined
      return isLost ? { ...answer, lost: true } : answer
    }),
  }
}

/** The records of the rows that are there: the one the person chose, that with the number, or that which had it. */
async function point(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  rows: readonly { readonly row: FileRow; readonly number: Numbered }[],
): Promise<readonly Pointed[]> {
  const chosen = rows.flatMap(({ row, number }): Pointed[] =>
    row.as === null ? [] : [{ row, number, id: row.as, by: 'choice' }],
  )
  const free = rows.filter(({ row }) => row.as === null)
  const by = (
    ids: ReadonlyMap<string, readonly string[]>,
    how: Pointed['by'],
    among: typeof free,
  ): Pointed[] =>
    among.flatMap(({ row, number }) => {
      const [id, ...more] = ids.get(foldOf(number)) ?? []
      return id === undefined || more.length > 0 ? [] : [{ row, number, id, by: how }]
    })
  const folds = (among: typeof free): string[] => [
    ...new Set(among.map(({ number }) => foldOf(number))),
  ]
  const today = by(await haveNumber(tx, writer, grant, folds(free)), 'number', free)
  const known = new Set(today.map(({ row }) => row))
  // what an own row had before says nothing: its own record is not known, and another one is not meant
  const left = free.filter(({ row }) => !known.has(row) && row.touched === undefined)
  return [
    ...chosen,
    ...today,
    ...by(await hadNumber(tx, writer, grant, folds(left)), 'former', left),
  ]
}

async function answerPointed(
  tx: ScopedDb,
  writer: RecordWriter,
  {
    model,
    pointed: all,
    operation,
    parts,
    answers,
    clock,
    proposes,
    after,
    uploads,
  }: {
    /** Of a file that was taken out of the table alone. */
    readonly uploads: FileUploads | null
    readonly after: After
    readonly model: RecordModel
    readonly pointed: readonly Pointed[]
    readonly operation: string | null
    readonly parts: CompareParts
    readonly answers: Map<FileRow, CompareAnswer>
    readonly clock: Clock
    readonly proposes: boolean
  },
): Promise<void> {
  const pointed = all.map((one) => ({ ...one, row: touchedOnly(one.row), asked: one.row }))
  const ids = [...new Set(pointed.map(({ id }) => id))]
  if (ids.length === 0) return
  const standing = await readStanding(tx, writer, {
    ...{ ids: new Map([[model.id, ids]]), links: ids, rows: [] },
  })
  const since =
    operation === null
      ? () => false
      : await changedSince(tx, writer, model, operation, [...standing.keys()])
  // of records that are not of the mark of their row, all the file has ever done to them
  const others = pointed.filter(({ own }) => own === undefined).map(({ id }) => [id, 0n] as const)
  const file =
    uploads === null ? null : await changesAfter(tx, writer, model, uploads, new Map(others))
  const left = await leftBehind(tx, writer, model, pointed, standing)
  const open: OpenProposals | null = proposes
    ? await openProposals(tx, writer, [...standing.keys()])
    : null
  const askerOf = await askerTeller(tx, writer, model.id, open)
  for (const one of pointed) {
    const now = { model, standing: standing.get(one.id) }
    const beside = {
      ...{
        since,
        after,
        file,
        clock,
        left: left.get(one.row) ?? new Map<string, readonly string[]>(),
      },
      ...{ open: open && (open.get(one.id) ?? NOTHING_OPEN), askerOf },
      runs: uploads?.runs ?? NO_RUNS,
    }
    answers.set(one.asked, answerThere(writer, one, now, parts, beside))
  }
}

/** Names whoever asked for what waits by the rule that names them in the list of what waits (proposals/read.ts). */
async function askerTeller(
  tx: ScopedDb,
  { access, userId }: RecordWriter,
  type: string,
  open: OpenProposals | null,
): Promise<(waits: PlaceOpen) => Waited['by']> {
  const actorOf = actorFor({ access, userId, seesPeople: seesOtherParties(access, type) })
  const theirs = new Map(
    [...(open?.values() ?? [])]
      .flatMap((places) => [...places.values()])
      .filter(({ askedBy }) => askedBy !== userId)
      .map((one) => [one.askedBy, actorOf({ userId: one.askedBy, partyId: one.partyId })]),
  )
  const tell = await tellActors(tx, [...theirs.values()])
  return ({ askedBy }) => {
    const actor = theirs.get(askedBy)
    return actor === undefined ? null : Told.valueOf(tell(actor))
  }
}

/** Row -> by path, what of a text that stands in a list of links the file does not name. */
async function leftBehind(
  tx: ScopedDb,
  writer: RecordWriter,
  model: RecordModel,
  pointed: readonly Pointed[],
  standing: ReadonlyMap<string, Standing>,
): Promise<ReadonlyMap<FileRow, ReadonlyMap<string, readonly string[]>>> {
  const leaving = pointed.flatMap(({ row, id }) => {
    const texts = textsOf(standing.get(id)?.data ?? {})
    return [...row.lists].flatMap(([path, to]) => {
      const [field, text] = [model.fields.get(path), texts[path]]
      return isOpenList(field) && text !== undefined && maySayMore(text)
        ? [{ row, field, text, to }]
        : []
    })
  })
  if (leaving.length === 0) return new Map()
  const parts = await partsLeft(tx, writer, leaving)
  const byRow = Map.groupBy(
    leaving.map((one, n) => ({ ...one, parts: parts[n] ?? [] })),
    ({ row }) => row,
  )
  return new Map(
    [...byRow].map(([row, own]) => [
      row,
      new Map(own.map(({ field, parts: left }) => [field.path, left])),
    ]),
  )
}
