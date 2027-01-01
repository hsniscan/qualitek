import { z } from 'zod/mini'
import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'

// What was done with many records of a project at once: uploads, changes of many rows, rules that were applied, and
// their undoing (decisions 0029 §6, 0034 §9). An operation is undone with revertOperation of records-client.ts.

const countsSchema = z.object({
  planned: z.number(),
  opened: z.number(),
  changed: z.number(),
  refused: z.number(),
  texts: z.number(),
})
const runSchema = z.object({
  id: z.string(),
  /** Null: the person reads no records of the type. */
  type: z.nullable(z.string()),
  status: z.enum(['writing', 'done', 'stopped', 'undoing', 'undone']),
  /** No part of it came for a while. */
  isStale: z.boolean(),
  canResume: z.boolean(),
  canUndo: z.boolean(),
  /** Null: the upload is somebody else's, and the person may not import records of every company. */
  fileName: z.nullable(z.string()),
  /** Null for who is neither told the name nor may undo the upload. */
  counts: z.nullable(countsSchema),
})
const operationSchema = z.object({
  /** Of an upload that has written nothing its own id: there is no operation. */
  id: z.string(),
  kind: z.string(),
  /** Null: nobody of the project any more. */
  actor: z.nullable(
    z.union([z.object({ id: z.string(), name: z.string() }), z.object({ other: z.literal(true) })]),
  ),
  at: z.string(),
  /** open, reverted, not_revertible. Of an upload it says nothing: that is `import`. */
  state: z.string(),
  canRevert: z.boolean(),
  /** Those this person is told a change of. */
  records: z.number(),
  import: z.nullable(runSchema),
})
const pageSchema = z.object({ operations: z.array(operationSchema), next: z.nullable(z.string()) })

export type RecentOperation = z.infer<typeof operationSchema>
export type RecentRun = z.infer<typeof runSchema>
export type RecentPage = z.infer<typeof pageSchema>

/** Of each operation its records are counted, which takes the time of the page: a large one has thousands. */
const PAGE = 20

export interface OperationsClient {
  /** The newest first; `before`: the `next` of the page before. */
  recentOperations(projectId: string, before?: string): Promise<ApiResult<RecentPage>>
}

export function createOperationsClient(api: ApiClient): OperationsClient {
  return {
    recentOperations: (projectId, before) => {
      const asked = new URLSearchParams({
        bulk: 'true',
        limit: String(PAGE),
        ...(before === undefined ? {} : { before }),
      })
      const url = `/api/projects/${encodeURIComponent(projectId)}/operations?${asked.toString()}`
      return api.request('GET', url, pageSchema)
    },
  }
}
