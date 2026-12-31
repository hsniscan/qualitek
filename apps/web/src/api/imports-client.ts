import type { ApiClient } from './api-client.ts'
import type { ApiResult } from './contract.ts'
import {
  chunkSchema,
  compareSchema,
  importRunSchema,
  opensSchema,
  undoCheckSchema,
  undoSchema,
  type CompareAnswer,
  type ImportRunView,
  type OpensAnswer,
} from './imports-schema.ts'
import { LONG_REQUEST_TIMEOUT_MS } from './records-client.ts'
import type { z } from 'zod/mini'

// The requests of the upload of a file (decision 0034, its contract, sections 2 and 3). What carries rows is handed over
// as the text that is sent: whoever repeats it repeats the same bytes, and the server knows the part by them.

export interface RunRequest {
  readonly person: string
  readonly type: string
  readonly importId: string
  readonly mappingId: string | null
  readonly fileName: string
  readonly fileHash: string
  readonly fileRows: number
}
export type ChunkResponse = z.infer<typeof chunkSchema>
export type UndoCheckResponse = z.infer<typeof undoCheckSchema>
export type UndoResponse = z.infer<typeof undoSchema>

export interface ImportsClient {
  /** Opens the upload and writes no record; the same request again has the same answer. */
  openRun(projectId: string, runId: string, asked: RunRequest): Promise<ApiResult<ImportRunView>>
  run(projectId: string, runId: string): Promise<ApiResult<ImportRunView>>
  /** `text`: a ChunkRequest. */
  writeChunk(
    projectId: string,
    runId: string,
    part: number,
    text: string,
  ): Promise<ApiResult<ChunkResponse>>
  stopRun(projectId: string, runId: string, person: string): Promise<ApiResult<ImportRunView>>
  checkUndo(
    projectId: string,
    runId: string,
    asked: { readonly person: string; readonly before: number | null },
  ): Promise<ApiResult<UndoCheckResponse>>
  undoPart(
    projectId: string,
    runId: string,
    asked: { readonly person: string; readonly part: number },
  ): Promise<ApiResult<UndoResponse>>
  /** `text`: a CompareRequest. Only reads. */
  compare(
    projectId: string,
    type: string,
    text: string,
    signal?: AbortSignal,
  ): Promise<ApiResult<{ readonly rows: readonly CompareAnswer[] }>>
  /** What a file names and is not there, before it is opened. `text`: an OpensRequest. Only reads. */
  opens(
    projectId: string,
    type: string,
    text: string,
    signal?: AbortSignal,
  ): Promise<ApiResult<OpensAnswer>>
}

export function createImportsClient(api: ApiClient): ImportsClient {
  const project = (id: string): string => `/api/projects/${encodeURIComponent(id)}`
  const of = (projectId: string, runId: string): string =>
    `${project(projectId)}/imports/${encodeURIComponent(runId)}`
  const ofType = (projectId: string, type: string): string =>
    `${project(projectId)}/records/${encodeURIComponent(type)}/import`
  const long = { timeoutMs: LONG_REQUEST_TIMEOUT_MS }
  return {
    openRun: (projectId, runId, asked) =>
      api.request('PUT', of(projectId, runId), importRunSchema, asked),
    run: (projectId, runId) => api.request('GET', of(projectId, runId), importRunSchema),
    writeChunk: (projectId, runId, part, raw) =>
      api.request(
        'POST',
        `${of(projectId, runId)}/chunks/${String(part)}`,
        chunkSchema,
        undefined,
        { ...long, raw },
      ),
    stopRun: (projectId, runId, person) =>
      api.request('POST', `${of(projectId, runId)}/stop`, importRunSchema, { person }),
    checkUndo: (projectId, runId, asked) =>
      api.request('POST', `${of(projectId, runId)}/undo/check`, undoCheckSchema, asked, long),
    undoPart: (projectId, runId, asked) =>
      api.request('POST', `${of(projectId, runId)}/undo`, undoSchema, asked, long),
    compare: (projectId, type, raw, signal) =>
      api.request('POST', `${ofType(projectId, type)}/compare`, compareSchema, undefined, {
        ...{ ...long, raw },
        ...(signal === undefined ? {} : { signal }),
      }),
    opens: (projectId, type, raw, signal) =>
      api.request('POST', `${ofType(projectId, type)}/opens`, opensSchema, undefined, {
        ...{ ...long, raw },
        ...(signal === undefined ? {} : { signal }),
      }),
  }
}
