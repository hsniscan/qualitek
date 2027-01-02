import type { ApiClient } from './api-client.ts'
import type { ApiResult, PartyKind } from './contract.ts'
import {
  chunkSchema,
  compareSchema,
  importRunSchema,
  opensSchema,
  savedMappingSchema,
  savedMappingsSchema,
  undoCheckSchema,
  undoSchema,
  type CompareAnswer,
  type ImportRunView,
  type OpensAnswer,
  type MappingDocument,
  type SavedMapping,
} from './imports-schema.ts'
import { partySchema, type Party } from './project-people-client.ts'
import { LONG_REQUEST_TIMEOUT_MS } from './records-client.ts'
import { z } from 'zod/mini'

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
  /** Of a file that was taken out of a table: what its uploads are known by (`OpenedMarks`). */
  readonly fileSource?: string | undefined
  /** The columns that were added to the table for it. */
  readonly newFields?: readonly string[] | undefined
}
export interface KeepMappingRequest {
  readonly person: string
  readonly name: string
  readonly sheetName: string | null
  readonly headerHash: string
  /** Null: a new one, whose id the page made. */
  readonly version: number | null
  readonly document: MappingDocument
}
export interface CompanyRequest {
  readonly person: string
  /** Made here; the same at every attempt. */
  readonly id: string
  readonly name: string
  readonly kind: PartyKind
}
const companiesSchema = z.object({ parties: z.array(partySchema) })
const companySchema = z.object({ id: z.string() })
export type ChunkResponse = z.infer<typeof chunkSchema>
export type UndoCheckResponse = z.infer<typeof undoCheckSchema>
export type UndoResponse = z.infer<typeof undoSchema>

export interface ImportsClient {
  /** Opens the upload and writes no record; the same request again has the same answer. */
  openRun(projectId: string, runId: string, asked: RunRequest): Promise<ApiResult<ImportRunView>>
  run(projectId: string, runId: string): Promise<ApiResult<ImportRunView>>
  /** The companies of the project, for whoever may open one; it is refused to anybody else. */
  companies(projectId: string): Promise<ApiResult<{ readonly parties: readonly Party[] }>>
  /** Before the first part. The answer is the id it has: one that was closed is opened again under its own. */
  openCompany(
    projectId: string,
    runId: string,
    asked: CompanyRequest,
  ): Promise<ApiResult<{ readonly id: string }>>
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
  /** Where the columns of earlier files went, the one used last first. */
  mappings(
    projectId: string,
    type: string,
  ): Promise<ApiResult<{ readonly mappings: readonly SavedMapping[] }>>
  keepMapping(
    projectId: string,
    type: string,
    mappingId: string,
    asked: KeepMappingRequest,
  ): Promise<ApiResult<SavedMapping>>
}

export function createImportsClient(api: ApiClient): ImportsClient {
  const project = (id: string): string => `/api/projects/${encodeURIComponent(id)}`
  const of = (projectId: string, runId: string): string =>
    `${project(projectId)}/imports/${encodeURIComponent(runId)}`
  const ofType = (projectId: string, type: string): string =>
    `${project(projectId)}/records/${encodeURIComponent(type)}/import`
  const mappings = (projectId: string, type: string): string =>
    `${ofType(projectId, type)}/mappings`
  const long = { timeoutMs: LONG_REQUEST_TIMEOUT_MS }
  return {
    openRun: (projectId, runId, asked) =>
      api.request('PUT', of(projectId, runId), importRunSchema, asked),
    run: (projectId, runId) => api.request('GET', of(projectId, runId), importRunSchema),
    companies: (projectId) => api.request('GET', `${project(projectId)}/people`, companiesSchema),
    openCompany: (projectId, runId, asked) =>
      api.request('POST', `${of(projectId, runId)}/parties`, companySchema, asked),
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
    mappings: (projectId, type) =>
      api.request('GET', mappings(projectId, type), savedMappingsSchema),
    keepMapping: (projectId, type, mappingId, asked) =>
      api.request(
        'PUT',
        `${mappings(projectId, type)}/${encodeURIComponent(mappingId)}`,
        savedMappingSchema,
        asked,
      ),
  }
}
