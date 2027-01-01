import type { ImportsClient } from '../api/imports-client.ts'
import type { SavedMapping } from '../api/imports-schema.ts'
import type { RemoteSecond } from './work-port.ts'

// Reads the kept mappings and keeps the one of this upload (decision 0034 §6). Whatever goes wrong here does not stop
// the upload: the columns are asked about once more the next time, and the person is told so.

type KeptWork = Pick<RemoteSecond, 'mappingToKeep' | 'mappingKept'>

export interface MappingKeeper {
  /** Before every sheet. Null: they could not be read. */
  load(): Promise<readonly SavedMapping[] | null>
  /** Its id, once it is kept as it stands now; null: it is not. One after the other. */
  keep(work: KeptWork, file: { name: string; sheetName: string | null }): Promise<string | null>
}

export function createMappingKeeper({
  client,
  projectId,
  person,
  type,
  newId,
  onTold,
}: {
  readonly client: Pick<ImportsClient, 'mappings' | 'keepMapping'>
  readonly projectId: string
  readonly person: string
  readonly type: string
  readonly newId: () => string
  /** `isLost`: what was just to be kept is not. */
  readonly onTold: (isLost: boolean) => void
}): MappingKeeper {
  /** One that is not read is not written over, nor given a double. */
  let isRead = false
  /** The same at every attempt, so that one whose answer was lost is not kept twice. */
  let freshId = newId()
  let last: { readonly text: string; readonly id: string } | null = null
  let queue: Promise<unknown> = Promise.resolve()

  async function keepNow(
    work: KeptWork,
    { name, sheetName }: { readonly name: string; readonly sheetName: string | null },
  ): Promise<string | null> {
    const made = await work.mappingToKeep(null)
    // A sheet without a heading: there is nothing to keep, and nothing is lost.
    if (made === null) return null
    const text = JSON.stringify([made.headerHash, made.document])
    if (last?.text === text) return last.id
    if (!isRead) {
      onTold(true)
      return null
    }
    const send = ({
      own,
      headerHash,
      document,
    }: typeof made): ReturnType<typeof client.keepMapping> =>
      client.keepMapping(projectId, type, own?.id ?? freshId, {
        ...{ person, name: own?.name ?? name, sheetName, headerHash, document },
        version: own?.version ?? null,
      })
    let answer = await send(made)
    if (!answer.ok && answer.error.code === 'version_conflict') {
      // Somebody has changed it: what this person did not touch stays as it is there now.
      const now = await client.mappings(projectId, type)
      const id = made.own?.id ?? freshId
      const theirs = now.ok ? now.data.mappings.find((one) => one.id === id) : undefined
      if (theirs !== undefined && theirs.headerHash !== made.headerHash) freshId = newId()
      const isOther = theirs?.headerHash !== made.headerHash
      const again = theirs === undefined || isOther ? null : await work.mappingToKeep(theirs)
      if (again !== null) answer = await send(again)
    }
    // An id is used up once it is there: under another heading comes another one.
    if (answer.ok && answer.data.id === freshId) freshId = newId()
    onTold(!answer.ok)
    if (!answer.ok) return null
    await work.mappingKept(answer.data)
    last = { text, id: answer.data.id }
    return answer.data.id
  }

  return {
    async load() {
      await queue
      freshId = newId()
      last = null
      const answer = await client.mappings(projectId, type)
      isRead = answer.ok
      return answer.ok ? answer.data.mappings : null
    },
    keep(work, file) {
      // The file may be closed, or the Worker gone, while it is on its way: whoever needs the rows finds that out.
      const next = queue.then(() => keepNow(work, file)).catch(() => null)
      queue = next
      return next
    },
  }
}
