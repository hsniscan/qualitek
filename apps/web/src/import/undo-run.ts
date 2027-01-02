import type { ApiResult } from '../api/contract.ts'
import type { ImportsClient, UndoCheckResponse, UndoResponse } from '../api/imports-client.ts'
import type { ImportRunView } from '../api/imports-schema.ts'
import { repeated, type Wait } from './repeat.ts'

// Undoing an upload (decision 0034 §2): first every part is asked about, then the last one is undone, and the one before
// it, until the server says that the upload is undone. Without a file: any upload can be undone so.

export interface UndoTools {
  readonly client: ImportsClient
  readonly projectId: string
  readonly person: string
  readonly wait: Wait
}

export type UndoChecked = ApiResult<{
  /** False: a record in it is closed to the person, and nothing is undone. */
  readonly ok: boolean
  /** Records that were changed since, by the person as well: they stay as they are. */
  readonly changedSince: number
  /** Of the whole upload, which each answer says; left out: it asked for nothing (decision 0034 §7). */
  readonly proposals?: UndoCheckResponse['proposals']
}>

export async function checkUndo(
  { client, projectId, person, wait }: UndoTools,
  runId: string,
): Promise<UndoChecked> {
  let before: number | null = null
  let changedSince = 0
  let proposals: UndoCheckResponse['proposals']
  do {
    const asked: { readonly person: string; readonly before: number | null } = { person, before }
    const part = await repeated(() => client.checkUndo(projectId, runId, asked), wait)
    if (!part.ok) return part
    changedSince += part.data.changedSince
    if (!part.data.ok) return { ok: true, data: { ok: false, changedSince } }
    proposals = part.data.proposals
    before = part.data.next
  } while (before !== null)
  return {
    ok: true,
    data: { ok: true, changedSince, ...(proposals === undefined ? {} : { proposals }) },
  }
}

export interface Undone {
  readonly run: ImportRunView
  readonly skipped: UndoResponse['skipped']
  /** Companies it had opened that stay open, as the person may not close them. */
  readonly partiesLeft: number
}

/** Goes on where it, or somebody else, stopped before. */
export async function undoRun(
  { client, projectId, person, wait }: UndoTools,
  first: ImportRunView,
  onPart: (undone: Undone) => void = () => undefined,
): Promise<ApiResult<Undone>> {
  let run = first
  const skipped: UndoResponse['skipped'][number][] = []
  let partiesLeft = 0
  const lost = new Set<number>()
  while (run.status !== 'undone') {
    const part = run.nextUndo ?? 0
    const answer = await repeated(
      () => client.undoPart(projectId, first.id, { person, part }),
      wait,
    )
    if (answer.ok) {
      skipped.push(...answer.data.skipped)
      run = answer.data.run
      partiesLeft = answer.data.partiesLeft
      onPart({ run, skipped, partiesLeft })
      continue
    }
    const { code } = answer.error
    const isElsewhere = code === 'already_undone' || code === 'chunk_out_of_order'
    // Somebody else undid this part: on with the next one. Asked once for each part, so that it ends.
    if (!isElsewhere || lost.has(part)) return answer
    lost.add(part)
    const now = await repeated(() => client.run(projectId, first.id), wait)
    if (!now.ok) return now
    run = now.data
  }
  return { ok: true, data: { run, skipped, partiesLeft } }
}
