// The worker's side of an installation: starts its process and ends it.
import { fork } from 'node:child_process'
import { join } from 'node:path'
import type { InstallationMessage } from './installation-process.ts'

export interface Installation {
  /** The address a person opens. */
  readonly origin: string
  readonly close: () => Promise<void>
}

export async function openInstallation(label: string): Promise<Installation> {
  // execArgv: Playwright's own loader must not follow into a process that Node runs as it is.
  const child = fork(join(import.meta.dirname, 'installation-process.ts'), [label], {
    execArgv: [],
    // On its own: Windows would end it together with a worker that is ended by force, before it
    // could delete its database. It still notices, because the channel closes.
    detached: true,
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  })
  const ended = new Promise<number | null>((resolve) => {
    child.once('exit', resolve)
  })
  const message = await Promise.race([
    new Promise<InstallationMessage>((resolve) => {
      child.once('message', (said) => {
        resolve(said as InstallationMessage)
      })
    }),
    ended.then((code): InstallationMessage => ({
      kind: 'failed',
      message: `The installation ended before it was ready (exit code ${String(code)})`,
    })),
  ])
  if (message.kind === 'failed') {
    await ended
    throw new Error(message.message)
  }
  return {
    origin: message.origin,
    close: async () => {
      if (child.connected) child.send('close')
      const code = await ended
      if (code !== 0) throw new Error(`The installation did not close cleanly (${String(code)})`)
    },
  }
}
