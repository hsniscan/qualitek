// What the engine says of a request of an upload, as the HTTP answer (decision 0034, contract §5): one table for its
// routes. A code that is missing here does not compile. Nothing was written.
import type { ChunkWritten, PartUndone, RunOpened, RunStopped, UndoChecked } from '@qualitek/engine'
import { replyForbidden, replyNotFound, type ProjectErrorReply } from '../projects/project-reply.ts'

export type RunRefused = Exclude<
  (RunOpened | RunStopped | ChunkWritten | UndoChecked | PartUndone)['outcome'],
  'opened' | 'stopped' | 'written' | 'checked' | 'undone'
>

const conflict = (code: string): ProjectErrorReply => ({ ok: false, status: 409, code })
const wrong = (field: string): ProjectErrorReply => ({
  ...{ ok: false, status: 400, code: 'validation_failed' },
  details: { fields: [{ field, rule: 'invalid' }] },
})

const ANSWERS: Readonly<Record<RunRefused, ProjectErrorReply>> = {
  not_found: replyNotFound,
  forbidden: replyForbidden,
  unknown_import: wrong('importId'),
  unknown_mapping: wrong('mappingId'),
  too_large: { ok: false, status: 413, code: 'payload_too_large' },
  person_changed: conflict('person_changed'),
  run_taken: conflict('run_taken'),
  chunk_taken: conflict('chunk_taken'),
  chunk_out_of_order: conflict('chunk_out_of_order'),
  not_resumable: conflict('not_resumable'),
  party_changed: conflict('party_changed'),
  definition_changed: conflict('definition_changed'),
  already_undone: conflict('already_undone'),
  time_zone_unknown: conflict('time_zone_unknown'),
}
export const runRefused = (outcome: RunRefused): ProjectErrorReply => ANSWERS[outcome]
