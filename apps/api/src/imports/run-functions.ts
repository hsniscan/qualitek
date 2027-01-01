// The functions of the routes of an upload (decision 0034 §2), bound as those that write records are
// (records/write-functions.ts). A writer is made only by those that need one: a route that reads has no lock of the
// project.
import {
  checkUndoRun,
  openRun,
  readRun,
  recordWriter,
  stopRun,
  undoRun,
  writeChunk,
  type ChunkAsked,
  type ChunkWritten,
  type ImportRunView,
  type PartUndone,
  type RunOpened,
  type RunRequest,
  type RunStopped,
  type UndoCheckRequest,
  type UndoChecked,
  type UndoRequest,
} from '@qualitek/engine'
import type { RecordRouteDeps } from '../projects/project-route.ts'

export interface RunFunctions {
  readonly open: (id: string, asked: RunRequest) => Promise<RunOpened>
  readonly read: (id: string) => Promise<ImportRunView | null>
  readonly write: (asked: ChunkAsked) => Promise<ChunkWritten>
  readonly stop: (id: string, person: string) => Promise<RunStopped>
  readonly checkUndo: (id: string, asked: UndoCheckRequest) => Promise<UndoChecked>
  readonly undo: (id: string, asked: UndoRequest) => Promise<PartUndone>
}

export const runFunctions: RecordRouteDeps<RunFunctions>['records'] = (
  tx,
  scope,
  { access, models },
) => {
  const writer = (): ReturnType<typeof recordWriter> => recordWriter(scope, { access, models })
  const reader = { access, models, userId: scope.userId, at: { projectId: scope.projectId } }
  return {
    open: (id, asked) => openRun(tx, writer(), id, asked),
    read: (id) => readRun(tx, reader, id),
    write: (asked) => writeChunk(tx, writer(), asked),
    stop: (id, person) => stopRun(tx, writer(), { id, person }),
    checkUndo: (id, asked) => checkUndoRun(tx, writer(), { id, ...asked }),
    undo: (id, asked) => undoRun(tx, writer(), { id, ...asked }),
  }
}
