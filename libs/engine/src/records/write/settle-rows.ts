/**
 * The questions the checks left open, answered from what was read under the locks (decision 0019 §4 step 6): each record
 * that was checked by itself becomes one that may be written, or is refused.
 */
import type { JsonObject, JsonValue } from '@qualitek/definition'
import { seesOtherParties } from '../../access/people-of-records.ts'
import type { Clock } from '../model/clock.ts'
import { errorAt, refusal } from '../model/errors.ts'
import type { Problem } from '../model/errors.ts'
import { evaluate } from '../model/evaluate.ts'
import type { Question } from '../model/questions.ts'
import { recordReader } from '../model/reader.ts'
import { settleWrite } from '../model/settle.ts'
import type { Answers } from '../model/settle.ts'
import type { LinkField, RecordModel } from '../model/types.ts'
import type { Facts } from './facts.ts'
import { planLinks } from './link-plan.ts'
import type { LinkPlan } from './link-plan.ts'
import type { OpenAction, OpenChange, OpenNew, OpenRow } from './open-rows.ts'
import { refusedValues, RowRefused } from './refused.ts'
import type { AcceptedRow, ErasedRow, RevivedRow, SettledRow, UpdatedRow } from './settled-row.ts'
import type { EndedLink } from './standing.ts'
import { planTables } from './table-plan.ts'
import type { RecordWriter } from './writer.ts'

export interface Known {
  readonly facts: Facts
  /** The records the request opens -> their type: they are not there yet, and may be linked to. */
  readonly beside: ReadonlyMap<string, string>
  /** The records the request deletes: nothing is linked to them any more. */
  readonly deleted: ReadonlySet<string>
  /** Of the records that are brought back: the links that ended with them. */
  readonly ended: ReadonlyMap<string, readonly EndedLink[]>
  readonly clock: Clock
}

type OnlyOf = Pick<Answers, 'party' | 'user' | 'link'>

/** Whom and what a record of `type` may name. */
function namesOf(
  { access, partyId }: RecordWriter,
  type: string,
  { facts, beside, deleted }: Known,
): OnlyOf {
  const seesOthers = seesOtherParties(access, type)
  return {
    party: ({ id }) => facts.openParties.has(id),
    user: ({ id, roles }) => {
      const person = facts.people.get(id)
      if (person === undefined) return false
      const fits = roles === null || roles.some((role) => person.roles.includes(role))
      return fits && (seesOthers || (partyId !== null && person.partyId === partyId))
    },
    link: ({ type: to, id }) => {
      if (access.reference(to) === null || deleted.has(id)) return false
      const there = facts.records.get(id)
      return there === undefined ? beside.get(id) === to : there.type === to && there.isSeen
    },
  }
}

function settledNew(
  writer: RecordWriter,
  { id, model, open, rights }: OpenNew,
  known: Known,
): SettledRow | RowRefused {
  const answers: Answers = {
    ...namesOf(writer, model.id, known),
    // about links that stand already: a new record has none, and nothing asks
    stands: () => false,
    max: () => false,
    once: () => false,
    kept: () => false,
  }
  const settled = settleWrite(open, { rights, answers })
  return settled.ok ? { op: 'create', id, model, write: settled.write } : refusedValues(id, settled)
}

/** What only all links of a record can say, those the person does not see too. */
function linksIn({ byField }: LinkPlan): Omit<Answers, keyof OnlyOf> {
  const targets = ({ place: { path } }: Question): readonly string[] =>
    (byField.get(path)?.after ?? []).map(({ target }) => target)
  return {
    stands: ({ place: { path, index = 0 } }) => (byField.get(path)?.stands[index] ?? null) !== null,
    max: (question) => targets(question).length <= question.max,
    once: (question) => new Set(targets(question)).size === targets(question).length,
    kept: (question) => targets(question).length > 0,
  }
}

const isFull = (entry: [string, JsonValue | null]): entry is [string, JsonValue] =>
  entry[1] !== null

const dataAfter = (
  now: JsonObject,
  changes: Readonly<Record<string, JsonValue | null>>,
): JsonObject => Object.fromEntries(Object.entries({ ...now, ...changes }).filter(isFull))

function settledChange(
  writer: RecordWriter,
  { id, model, open, rights, now, judged }: OpenChange,
  known: Known,
): UpdatedRow | RowRefused {
  const links = planLinks(open.links, now.links ?? [])
  const answers: Answers = { ...namesOf(writer, model.id, known), ...linksIn(links) }
  // a link the person does not see keeps its place too
  const holdsLink = (name: string, slot: number | null): boolean =>
    links.after.some((link) => link.field === name && (slot === null || link.position === slot))
  const settled = settleWrite(open, { rights, answers, holdsLink })
  if (!settled.ok) return refusedValues(id, settled)
  const write = judged ? settled.write.alsoFilled(now.data, judged, []) : settled.write
  return {
    ...{ op: 'update', id, model, now, write, links },
    rows: planTables(write.tables, now.rows ?? []),
    after: dataAfter(now.data, write.data),
    sees: now.view.shows,
  }
}

/** Whether the field needs a link on this record. */
function isNeeded(model: RecordModel, field: LinkField, data: JsonObject, clock: Clock): boolean {
  if (!field.required) return false
  if (field.visibleWhen === null) return true
  const asked = { model, data, links: new Map(), isNew: false, wrong: [], awaited: null }
  return evaluate(field.visibleWhen, { read: recordReader(asked)(null), clock }) === true
}

/** The record with the links that ended with it; one whose target is gone stays away, unless it is needed. */
export function revived(
  { id, model, now }: OpenAction,
  { ended, deleted, clock }: Pick<Known, 'ended' | 'deleted' | 'clock'>,
): RevivedRow | RowRefused {
  const all = ended.get(id) ?? []
  const isGone = (link: EndedLink): boolean => !link.isLive || deleted.has(link.target)
  const links = all.filter((link) => !isGone(link))
  const lost = [...new Set(all.filter(isGone).map(({ field }) => field))]
  const missing = lost.filter((name) => {
    const field = model.fields.get(name)
    if (field?.type !== 'link' || links.some((link) => link.field === name)) return false
    const inKey = model.key.some((part) => part.field === name)
    return inKey || isNeeded(model, field, now.data, clock)
  })
  if (missing.length > 0) return new RowRefused(id, { code: 'target_deleted' })
  return { op: 'restore', id, model, now, links, lost, sees: now.view.shows }
}

export function settledRow(
  writer: RecordWriter,
  row: OpenRow,
  known: Known,
): AcceptedRow | RowRefused {
  switch (row.op) {
    case 'create':
      return settledNew(writer, row, known)
    case 'update':
      return settledChange(writer, row, known)
    case 'delete':
      return { op: 'delete', id: row.id, model: row.model, now: row.now } satisfies ErasedRow
    case 'restore':
      return revived(row, known)
  }
}

/** Errors at fields of a record, of which the person is told those they see. */
export function wrongAt(
  id: string,
  paths: readonly string[],
  code: Problem['code'],
  sees: (path: string) => boolean,
): RowRefused {
  const problems = paths.map((path): Problem => ({
    ...errorAt({ path }, code),
    ...(sees(path) ? {} : { unseen: true }),
  }))
  return refusedValues(id, refusal(problems))
}
