// The worker's side of an installation: starts its process and ends it.
import { fork } from 'node:child_process'
import { join } from 'node:path'
import type { InstallationMessage, InstallationRequest } from './installation-process.ts'
import type { CutDemo, MadeRecords } from './records.ts'

export interface Installation {
  /** The address a person opens. */
  readonly origin: string
  /** Puts made-up records into a project; one call after the other. */
  readonly addRecords: (records: MadeRecords) => Promise<void>
  /** Somebody archives the project; one call after the other too. */
  readonly archive: (projectId: string) => Promise<void>
  /** Another project beside this one: a demo project whose filling was cut off two minutes ago. */
  readonly cutDemo: (demo: CutDemo) => Promise<void>
  readonly close: () => Promise<void>
}

/** `packages`: the folder of the packages it offers; null for the ready ones. */
export async function openInstallation(
  label: string,
  packages: string | null = null,
): Promise<Installation> {
  // execArgv: Playwright's own loader must not follow into a process that Node runs as it is.
  const child = fork(
    join(import.meta.dirname, 'installation-process.ts'),
    [label, packages ?? ''],
    {
      execArgv: [],
      // On its own: Windows would end it together with a worker that is ended by force, before it
      // could delete its database. It still notices, because the channel closes.
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    },
  )
  const ended = new Promise<number | null>((resolve) => {
    child.once('exit', resolve)
  })
  const nextMessage = (): Promise<InstallationMessage> =>
    Promise.race([
      new Promise<InstallationMessage>((resolve) => {
        child.once('message', (said) => {
          resolve(said as InstallationMessage)
        })
      }),
      ended.then((code): InstallationMessage => ({
        kind: 'failed',
        message: `The installation ended before it answered (exit code ${String(code)})`,
      })),
    ])
  const send = (request: InstallationRequest): void => {
    child.send(request)
  }
  const written = async (request: InstallationRequest): Promise<void> => {
    const answer = nextMessage()
    send(request)
    const said = await answer
    if (said.kind === 'written' && said.error === null) return
    const why = said.kind === 'written' ? said.error : said.kind === 'failed' && said.message
    throw new Error(`It was not written: ${String(why)}`)
  }
  const message = await nextMessage()
  if (message.kind !== 'ready') {
    await ended
    throw new Error(message.kind === 'failed' ? message.message : 'The installation did not open')
  }
  return {
    origin: message.origin,
    addRecords: (records) => written({ records }),
    archive: (projectId) => written({ archived: projectId }),
    cutDemo: (cut) => written({ cut }),
    close: async () => {
      if (child.connected) send('close')
      const code = await ended
      if (code !== 0) throw new Error(`The installation did not close cleanly (${String(code)})`)
    },
  }
}
