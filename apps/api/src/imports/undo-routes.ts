// Undoing an upload (decision 0034 §2): first the rights to all of it, a few parts in a request, then part after part.
// The right to import is not asked: what it wrote are records like any other.
import type { UndoCheckRequest, UndoRequest } from '@qualitek/engine'
import { createAtOnce } from '../projects/at-once.ts'
import { projectRoute, replyOk } from '../projects/project-route.ts'
import { samePerson } from '../records/same-person.ts'
import type { ImportRoute } from './routes.ts'
import { runFunctions, type RunFunctions } from './run-functions.ts'
import { runParams, validateUndoCheck, validateUndoPart, type OneRun } from './run-input.ts'
import { runRefused } from './run-outcomes.ts'

/** Of one person at the same time, the question before it included; the parts they write are counted by themselves. */
export const UNDOS_AT_ONCE = 1

export const undoRoutes: ImportRoute = (app, scoped, { logger, allBatches }) => {
  const deps = { ...scoped, records: runFunctions }
  const undos = createAtOnce(UNDOS_AT_ONCE)

  projectRoute<RunFunctions, UndoCheckRequest, undefined, OneRun>(app, deps, {
    method: 'post',
    path: '/imports/:runId/undo/check',
    // It writes nothing, but it is asked in the turn of who writes, as the undoing itself.
    mode: 'write',
    access: { kind: 'records', people: true },
    params: runParams,
    validate: validateUndoCheck,
    atOnce: undos,
    beforeScope: samePerson,
    inAll: allBatches,
    handler: async ({ records, input, params: { runId } }) => {
      const checked = await records.checkUndo(runId, input)
      return checked.outcome === 'checked' ? replyOk(checked.response) : runRefused(checked.outcome)
    },
  })
  projectRoute<RunFunctions, UndoRequest, undefined, OneRun>(app, deps, {
    method: 'post',
    path: '/imports/:runId/undo',
    mode: 'write',
    access: { kind: 'records', people: true },
    params: runParams,
    validate: validateUndoPart,
    atOnce: undos,
    beforeScope: samePerson,
    inAll: allBatches,
    handler: async ({ records, scope: { projectId }, input, params: { runId } }) => {
      const undone = await records.undo(runId, input)
      if (undone.outcome === 'undone') return replyOk(undone.response)
      if (undone.outcome === 'time_zone_unknown')
        logger.error('the time zone of a project is not known here', { projectId })
      return runRefused(undone.outcome)
    },
  })
}
