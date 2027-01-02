// A table taken out to Excel (decision 0035 §1, §4). The page writes the file; here it gets the
// records once, their values part by part, and when the file comes back what its marks stand for.
// All of it reads only, and counts among the reads one person has running.
import type {
  ExportAsked,
  ExportIds,
  ExportRows,
  ExportRowsAsked,
  ListRefused,
  OpenedMarks,
  OpenMarks,
} from '@qualitek/engine'
import { IMPORT_LIMITS } from '@qualitek/engine'
import type { Hono } from 'hono'
import type { AuthEnv } from '../auth/routes.ts'
import type { AtOnce } from '../projects/at-once.ts'
import {
  projectRoute,
  replyForbidden,
  replyOk,
  type ProjectReply,
  type ProjectRouteDeps,
  type RecordRouteDeps,
} from '../projects/project-route.ts'
import { fieldKey, type ExportMarks, type MarkPlace } from './export-marks.ts'
import { validateExport, validateExportRows, validateOpen } from './input.ts'
import type { RecordFunctions } from './record-functions.ts'
import { typeParams, type OneType } from './record-params.ts'

interface ExportDeps {
  readonly reads: AtOnce
  readonly marks: ExportMarks
  readonly refused: (projectId: string, refusal: ListRefused) => ProjectReply
}

/** Of a mark that is not known, and of one whose record the person does not see: the same. */
const UNKNOWN = null

/** What the marks of a file open to this person. */
async function openMarks(
  records: Pick<RecordFunctions, 'seenPaths' | 'writtenByFile'>,
  grant: Parameters<RecordFunctions['seenPaths']>[0],
  { marks, at }: { readonly marks: ExportMarks; readonly at: MarkPlace },
  asked: OpenMarks,
): Promise<OpenedMarks> {
  const sealed = marks.openPaths(at, asked.fileMark)
  if (sealed === null) return { paths: [], rows: asked.marks.map(() => UNKNOWN), source: null }
  const opened = asked.marks.map((mark) => marks.open(at, mark))
  const ids = [...new Set(opened.flatMap((one) => one?.id ?? []))]
  const seen = await records.seenPaths(grant, { ids, paths: sealed })
  const rows = opened.map((one) => {
    const whole = one === null ? undefined : seen.records.get(one.id)
    if (one === null || whole === undefined) return UNKNOWN
    return sealed.map((path, n) => (whole[n] === true ? fieldKey(one.cellKey, path) : null))
  })
  const source = marks.sourceOf(asked.fileMark)
  // a record the person does not see is none here either
  const told = opened.map((one, n) => (rows[n] === UNKNOWN ? null : one))
  const again = await records.writtenByFile({ type: at.type, source, marks: told, paths: sealed })
  if (again === null) return { paths: seen.paths, rows, source }
  // of a value the person does not see whole it is not said that it was changed
  const ofSeen = again.map((places, n) =>
    places.filter((place) => typeof rows[n]?.[place] === 'string'),
  )
  return { paths: seen.paths, rows, source, again: ofSeen }
}

export function exportRoutes(
  app: Hono<AuthEnv>,
  deps: ProjectRouteDeps & RecordRouteDeps<RecordFunctions>,
  { reads, marks, refused }: ExportDeps,
): void {
  projectRoute<RecordFunctions, ExportAsked, undefined, OneType, 'export'>(app, deps, {
    method: 'post',
    path: '/records/:type/export',
    mode: 'read',
    access: { kind: 'record', action: 'export', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateExport,
    atOnce: reads,
    handler: async ({ records, grant, input, params: { type }, scope: { projectId } }) => {
      const found = await records.exportIds(grant, input)
      if (!found.ok) {
        if (found.code !== 'too_many') return refused(projectId, found)
        return replyOk({ ...found, max: IMPORT_LIMITS.fileRows } satisfies ExportIds)
      }
      const fileMark = marks.sealPaths({ projectId, type }, input.columns)
      const stamp = await records.stamp()
      return replyOk({ ok: true, ids: found.ids, fileMark, stamp } satisfies ExportIds)
    },
  })
  projectRoute<RecordFunctions, ExportRowsAsked, undefined, OneType, 'export'>(app, deps, {
    method: 'post',
    path: '/records/:type/export/rows',
    mode: 'read',
    access: { kind: 'record', action: 'export', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateExportRows,
    atOnce: reads,
    handler: async ({ records, grant, input, params: { type }, scope: { projectId } }) => {
      const read = await records.exportRows(grant, input)
      if (!read.ok) return refused(projectId, read)
      const at = { projectId, type }
      const rows = read.rows.map(({ row, seq }) => ({
        ...row,
        ...marks.seal(at, { id: row.id, seq }),
      }))
      return replyOk({ rows, stamp: await records.stamp() } satisfies ExportRows)
    },
  })
  projectRoute<RecordFunctions, OpenMarks, undefined, OneType, 'read'>(app, deps, {
    method: 'post',
    path: '/records/:type/export/open',
    mode: 'read',
    access: { kind: 'record', action: 'read', type: ({ params }) => params.type },
    params: typeParams,
    validate: validateOpen,
    atOnce: reads,
    handler: async ({ records, access, grant, input, params: { type }, scope: { projectId } }) => {
      // it only reads, so the gate asks to read; what is seen is told to whoever may upload alone
      if (access.record(type, 'import') === null) return replyForbidden
      return replyOk(await openMarks(records, grant, { marks, at: { projectId, type } }, input))
    },
  })
}
