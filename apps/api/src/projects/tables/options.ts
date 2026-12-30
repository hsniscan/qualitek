// The options of a list, changed from a column that shows them (decision 0031, "6b-4'ün tarifi", Parça B): what the page
// of the column says of them, and changing them; the steps of a change are in flow.ts. The list is that of every table
// that uses it, and none is said to have a name or an id: that of an added column is called as the column was at first.
// Nothing is written into any record, and no name of an option into the log.
import { randomBytes } from 'node:crypto'
import { jsonEqual, optionUses, type JsonObject, type OptionUse } from '@qualitek/definition'
import { arr, get, str } from '@qualitek/definition/json'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  lookedUpFields,
  optionCounts,
  optionFacts,
  optionFields,
  planEditOptions,
  ruleRows,
  type CompiledAccess,
  type OptionFacts,
  type OptionsPlan,
  type OwnColumn,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import { createRecent } from '../access/recent.ts'
import type { ProjectErrorReply, ProjectReply } from '../project-reply.ts'
import { readDocument } from '../roles/change-sql.ts'
import type { Label } from '../roles/labels.ts'
import type { Entered } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import type { Asked } from './handlers.ts'
import type { OptionsInput } from './input.ts'
import { failureReply, type OptionsTold } from './outcomes.ts'
import { keptBy, type KeptBy } from './removal.ts'

/** Where the project names an option, or the rows of a rule table that are looked up by it (decision 180). */
export type KeptOption =
  KeptBy | { readonly kind: 'rule_rows'; readonly labels: readonly Label[]; readonly rows: number }

/** Definitions of which it is remembered where they name an option: a stored one never changes. */
const REMEMBERED = 200

/** Where a definition names the options of all its lists: worked out once, it takes as long as to validate it. */
export type UsesOf = (versionId: string, definition: JsonObject) => readonly OptionUse[]
export function rememberOptionUses(): UsesOf {
  const known = createRecent<readonly OptionUse[]>(REMEMBERED)
  return (versionId, definition) => {
    const before = known.get(versionId)
    if (before !== undefined) return before
    const uses = optionUses(definition)
    known.set(versionId, uses)
    return uses
  }
}

/** What keeps each of these options from being closed, in their order; the rows are asked for every time. */
async function keptOptions(
  tx: ScopedDb,
  projectId: string,
  definition: JsonObject,
  { list, items, ruleTables }: OptionFacts,
  options: readonly string[],
): Promise<readonly { readonly option: string; readonly keptBy: readonly KeptOption[] }[]> {
  const found = await ruleRows(tx, projectId, lookedUpFields(definition, list), options)
  return options.map((option) => {
    const places = items.find(({ id }) => id === option)?.places ?? []
    const looked = found.flatMap((one): KeptOption[] => {
      const label = ruleTables.find(({ type }) => type === one.type)?.label
      if (one.option !== option) return []
      return [{ kind: 'rule_rows', labels: label === undefined ? [] : [label], rows: one.rows }]
    })
    return { option, keptBy: [...keptBy(definition, places), ...looked] }
  })
}

export interface OptionsAsked extends OwnColumn {
  readonly projectId: string
  readonly versionId: string
  readonly definition: JsonObject
  readonly compiled: CompiledAccess
}

/** The options of a column that has some, for its page; undefined: it is no such column. */
export async function optionsPart(
  tx: ScopedDb,
  usesOf: UsesOf,
  { projectId, versionId, definition, compiled, view, field }: OptionsAsked,
): Promise<object | undefined> {
  const uses = usesOf(versionId, definition)
  const facts = optionFacts(definition, { view, field }, compiled, uses)
  if (!facts.ok) return undefined
  const { onlyNames, limit, items, tables, ruleTables } = facts
  const ids = items.map(({ id }) => id)
  const kept = await keptOptions(tx, projectId, definition, facts, ids)
  return {
    ...{ onlyNames, limit, tables, ruleTables },
    items: items.map(({ id, label, isOpen }, i) => ({
      ...{ id, label, isOpen, keptBy: kept[i]?.keptBy ?? [] },
    })),
  }
}

export interface OptionsBack extends OwnColumn {
  readonly projectId: string
  readonly compiled: CompiledAccess
  /** In force, and the one it goes back to. */
  readonly definition: JsonObject
  readonly previous: JsonObject
}

/**
 * Taking a change back closes what it opened, and an option may have come into a row of a rule table since (decision
 * 180): null, or the same refusal as to closing it. Where the project itself names one is not asked: it did so before.
 */
export async function keptFromGoingBack(
  tx: ScopedDb,
  { projectId, compiled, definition, previous, view, field }: OptionsBack,
): Promise<ProjectErrorReply | null> {
  const facts = optionFacts(definition, { view, field }, compiled, [])
  if (!facts.ok) return null
  const before = arr(get(get(get(previous, 'option_lists'), facts.list), 'items'))
  const wasClosed = new Set(
    before.filter((one) => get(one, 'active') === false).map((one) => str(get(one, 'id'))),
  )
  const ids = facts.items
    .filter(({ id, isOpen }) => isOpen && wasClosed.has(id))
    .map(({ id }) => id)
  const all = await keptOptions(tx, projectId, definition, facts, ids)
  const options = all.filter(({ keptBy: kept }) => kept.length > 0)
  return options.length === 0 ? null : failureReply('option_not_closable', { details: { options } })
}

/**
 * Never from the request, and no number that comes after the last: one that was taken back and the next are two, and
 * whether an option was written into a record is asked by its id alone (app_option_is_written).
 */
const newOptionId = (): string => `option_${randomBytes(6).toString('hex')}`

/** What the person agrees to: names and numbers. Those that are added are not in any record yet. */
async function toldOf(
  tx: ScopedDb,
  projectId: string,
  definition: JsonObject,
  { list, effect }: OptionsPlan,
): Promise<OptionsTold> {
  const { renamed, added, closed, opened, onlyNames, tables, ruleTables } = effect
  const asked = [...renamed, ...closed].map(({ option }) => option)
  const counts = await optionCounts(tx, projectId, optionFields(definition, list), asked)
  const filled = (option: string): number => counts[asked.indexOf(option)] ?? 0
  return {
    kind: 'options',
    renamed: renamed.map(({ option, was, label, usedIn, losesShort }) => ({
      ...{ was, label, filled: filled(option), usedIn: keptBy(definition, usedIn) },
      ...(losesShort === undefined ? {} : { losesShort }),
    })),
    added,
    closed: closed.map(({ option, label }) => ({ label, filled: filled(option) })),
    opened: opened.map(({ label }) => label),
    ...{ onlyNames, tables, ruleTables },
  }
}

const inOrder = <T>(all: readonly T[], idOf: (one: T) => string): T[] =>
  all.toSorted((a, b) => (idOf(a) < idOf(b) ? -1 : idOf(a) > idOf(b) ? 1 : 0))

export const optionsHandler =
  (logger: Logger, usesOf: UsesOf) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, field, names, added, closed, opened, confirmed }: OptionsInput,
    { tokenHash, startedAt }: Entered,
    { access: { compiled }, params: { viewId: view } }: Asked,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    const { projectId } = scope
    // The order somebody chose them in is not another request; that of those that are added is their place.
    const asked = {
      names: inOrder(names, ({ option }) => option).map((one) => ({ ...one })),
      added: [...added],
      closed: inOrder(closed, (one) => one),
      opened: inOrder(opened, (one) => one),
    }
    return changeTable(request, {
      action: 'edit_options',
      view,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' &&
        told.action === 'edit_options' &&
        told.field === field &&
        jsonEqual(told.asked, asked),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, projectId, baseVersionId)
        const uses = usesOf(baseVersionId, definition)
        const facts = optionFacts(definition, { view, field }, compiled, uses)
        if (!facts.ok) return facts
        const wanted = { view, field, names, added, closed, opened }
        const plan = planEditOptions(definition, wanted, added.map(newOptionId), compiled, uses)
        if (!plan.ok && plan.code !== 'option_not_closable') return plan
        const closing = facts.items.filter((one) => one.isOpen && closed.includes(one.id))
        const refuseKept = async (): Promise<ProjectErrorReply | null> => {
          const ids = closing.map((one) => one.id)
          const all = await keptOptions(tx, projectId, definition, facts, ids)
          const options = all.filter((one) => one.keptBy.length > 0)
          if (options.length === 0) return null
          return failureReply('option_not_closable', { details: { options } })
        }
        const kept = await refuseKept()
        if (kept !== null) return kept
        if (!plan.ok) return failureReply(plan.code)
        const { effect } = plan
        const counts = {
          ...{ renamed: effect.renamed.length, added: effect.added.length },
          ...{ closed: effect.closed.length, opened: effect.opened.length },
        }
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'edit_options', view, type: plan.recordType, field, asked, counts },
          effect: confirmed ? null : await toldOf(tx, projectId, definition, plan),
          // a rule may have been written while this request waited
          checkRecords: refuseKept,
        }
      },
    })
  }
