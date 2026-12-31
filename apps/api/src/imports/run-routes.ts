// Opening an upload, writing its parts and ending it where it is (decision 0034 §2). The project is locked by the scope
// and the upload by the engine; when somebody else is in the way the handler runs again, so nothing in it may count or
// remember (records/write-routes.ts).
import { IdTakenError, type ChunkWritten } from '@qualitek/engine'
import { createAtOnce } from '../projects/at-once.ts'
import {
  projectRoute,
  replyNotFound,
  replyOk,
  type ProjectReply,
} from '../projects/project-route.ts'
import { logMisfits } from '../records/fill-routes.ts'
import { samePerson } from '../records/same-person.ts'
import { ID_TAKEN } from '../records/write-outcomes.ts'
import { logUnseen } from '../records/write-routes.ts'
import type { ImportRoute } from './routes.ts'
import { runFunctions, type RunFunctions } from './run-functions.ts'
import {
  partParams,
  runParams,
  validateChunk,
  validateRun,
  validateStop,
  type ChunkInput,
  type OnePart,
  type OneRun,
} from './run-input.ts'
import { runRefused } from './run-outcomes.ts'
import type { RunRequest, StopRequest } from '@qualitek/engine'

/** Of one person at the same time. A part beside its undoing: from another tab the person may stop what this one writes. */
export const CHUNKS_AT_ONCE = 1
/** Requests about an upload that write no record. */
export const RUN_REQUESTS_AT_ONCE = 3

export const runRoutes: ImportRoute = (app, scoped, { logger, allBatches }) => {
  const deps = { ...scoped, records: runFunctions }
  const small = createAtOnce(RUN_REQUESTS_AT_ONCE)

  projectRoute<RunFunctions, RunRequest, undefined, OneRun, 'import'>(app, deps, {
    method: 'put',
    path: '/imports/:runId',
    mode: 'write',
    access: { kind: 'record', action: 'import', type: ({ input }) => input.type },
    params: runParams,
    validate: validateRun,
    atOnce: small,
    beforeScope: samePerson,
    handler: async ({ records, input, params: { runId } }) => {
      const opened = await records.open(runId, input)
      return opened.outcome === 'opened' ? replyOk(opened.run) : runRefused(opened.outcome)
    },
  })
  projectRoute<RunFunctions, undefined, undefined, OneRun>(app, deps, {
    method: 'get',
    path: '/imports/:runId',
    mode: 'read',
    // Which type it is of only the upload says; the engine asks who may see it.
    access: { kind: 'records' },
    params: runParams,
    atOnce: small,
    handler: async ({ records, params: { runId } }) => {
      const run = await records.read(runId)
      return run === null ? replyNotFound : replyOk(run)
    },
  })
  projectRoute<RunFunctions, StopRequest, undefined, OneRun>(app, deps, {
    method: 'post',
    path: '/imports/:runId/stop',
    mode: 'write',
    // Whoever began it may end it, whatever has become of their rights: it writes no record.
    access: { kind: 'records' },
    params: runParams,
    validate: validateStop,
    atOnce: small,
    beforeScope: samePerson,
    handler: async ({ records, input: { person }, params: { runId } }) => {
      const stopped = await records.stop(runId, person)
      return stopped.outcome === 'stopped' ? replyOk(stopped.run) : runRefused(stopped.outcome)
    },
  })

  const answerOf = (projectId: string, wrote: ChunkWritten): ProjectReply => {
    if (wrote.outcome !== 'written') {
      if (wrote.outcome === 'time_zone_unknown')
        logger.error('the time zone of a project is not known here', { projectId })
      return runRefused(wrote.outcome)
    }
    logUnseen(logger, { projectId, type: wrote.response.run.type }, wrote.refused)
    logMisfits(logger, projectId, wrote.misfits)
    return replyOk(wrote.response)
  }
  projectRoute<RunFunctions, ChunkInput, undefined, OnePart>(app, deps, {
    method: 'post',
    path: '/imports/:runId/chunks/:part',
    mode: 'write',
    // As above: the engine asks for the right to import the type of the upload, with every part.
    access: { kind: 'records' },
    params: partParams,
    validate: validateChunk,
    atOnce: createAtOnce(CHUNKS_AT_ONCE),
    beforeScope: samePerson,
    inAll: allBatches,
    handler: async ({ records, scope: { projectId }, input, params }) => {
      try {
        return answerOf(projectId, await records.write({ ...input, ...params }))
      } catch (error) {
        if (error instanceof IdTakenError) return ID_TAKEN
        throw error
      }
    },
  })
}
