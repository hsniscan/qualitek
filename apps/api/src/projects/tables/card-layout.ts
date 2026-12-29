// How the card of a type is arranged for everybody (decision 0032, "7c'nin tarifi", Adım A2): what the page begins from,
// another arrangement, and taking it back: what each has of its own; the steps of a change are in flow.ts. The plan holds
// what the person was not told as well, so nothing but its effect is ever in an answer.
import { randomBytes } from 'node:crypto'
import { jsonEqual, type JsonObject } from '@qualitek/definition'
import type { ProjectScope, ScopedDb } from '@qualitek/db/query'
import {
  cardDesign,
  effectiveAccess,
  planArrangeCard,
  type Access,
  type AccessPerson,
  type TableRefused,
} from '@qualitek/engine'
import type { Logger } from '../../logger.ts'
import type { OneType } from '../../records/record-params.ts'
import { replyOk, type ProjectReply } from '../project-reply.ts'
import { findWriter, readDocument, type StoredChange } from '../roles/change-sql.ts'
import type { Entered } from './before-scope.ts'
import { changeTable, type TableRequest } from './flow.ts'
import { takeBack, type PassesNoChange } from './handlers.ts'
import type { CardDesignParams, CardLayoutInput, TableRevertInput } from './input.ts'
import { failureReply } from './outcomes.ts'
import { isAppliedChange, isOf, tableOf } from './sql.ts'

/** What the gate found out, with the type of the address. */
interface AskedCard<P extends OneType = OneType> {
  readonly access: Access
  readonly params: P
}

/** Of a new tab or box. Never from the request: under the id of one that is gone it would be taken for that one. */
const newId = (): string => randomBytes(6).toString('hex')

/** Who changes the roles need not read the type; asked again under the lock, with the roles they have by then. */
const unread =
  ({ compiled }: Access, type: string) =>
  (person: AccessPerson): TableRefused | null =>
    effectiveAccess(compiled, person).record(type, 'read') === null
      ? { ok: false, code: 'not_found' }
      : null

/**
 * The last change, if it is of this card and can be taken back; no more than that it is there: by the number of what it
 * moved one could tell that there is something they do not see.
 */
function undoOf(writer: StoredChange | undefined, card: string): object | null {
  if (writer === undefined || !isAppliedChange(writer)) return null
  const told = tableOf(writer)
  if (told?.action !== 'arrange_card' || !isOf(told, { card })) return null
  return { patchId: writer.id, at: writer.at.toISOString() }
}

export const cardDesignHandler =
  (passesNoChange: PassesNoChange) =>
  async (
    tx: ScopedDb,
    { projectId, projectStatus, definitionVersionId: baseVersionId }: ProjectScope,
    _input: undefined,
    _before: undefined,
    { access, params: { type } }: AskedCard<CardDesignParams>,
  ): Promise<ProjectReply> => {
    if (projectStatus !== 'active') return failureReply('project_archived')
    // The gate has read the same version: without one it answered setup_pending.
    if (baseVersionId === null) return failureReply('not_found')
    const definition = await readDocument(tx, projectId, baseVersionId)
    const design = cardDesign(definition, access, type)
    if (design === null) return failureReply('not_found')
    const undo = undoOf(await findWriter(tx, projectId, baseVersionId), type)
    return replyOk({
      ...{ baseVersionId, isOutdated: passesNoChange(baseVersionId, definition) },
      ...{ ...design, undo },
    })
  }

export const cardLayoutHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, baseVersionId, tabs, hidden, confirmed }: CardLayoutInput,
    { tokenHash, startedAt }: Entered,
    { access, params: { type } }: AskedCard,
  ): Promise<ProjectReply> => {
    const request: TableRequest = { tx, scope, tokenHash, logger, startedAt, id, confirmed }
    // Nothing in it is undefined (validateCardLayout), so it is stored as it is.
    const asked = { tabs, hidden } as unknown as JsonObject
    return changeTable(request, {
      action: 'arrange_card',
      card: type,
      revertsId: null,
      isSame: ({ status }, told) =>
        status === 'applied' && told.action === 'arrange_card' && jsonEqual(told.asked, asked),
      stale: 'definition_changed',
      prepare: async () => {
        if (scope.definitionVersionId !== baseVersionId) return failureReply('definition_changed')
        const definition = await readDocument(tx, scope.projectId, baseVersionId)
        const plan = planArrangeCard(definition, access, { type, tabs, hidden }, newId)
        if (!plan.ok) return plan
        return {
          ok: true,
          baseId: baseVersionId,
          definition: plan.definition,
          patch: plan.patch,
          told: { action: 'arrange_card', type, asked },
          effect: plan.effect,
          check: unread(access, type),
        }
      },
    })
  }

export const cardRevertHandler =
  (logger: Logger) =>
  async (
    tx: ScopedDb,
    scope: ProjectScope,
    { id, patchId }: TableRevertInput,
    { tokenHash, startedAt }: Entered,
    { access, params: { type } }: AskedCard,
  ): Promise<ProjectReply> => {
    if (access.record(type, 'read') === null) return failureReply('not_found')
    const request = { tx, scope, tokenHash, logger, startedAt, id, confirmed: true }
    return takeBack(request, { card: type, patchId }, unread(access, type))
  }
