import { useEffect, useState } from 'react'
import type { RecordsClient } from '../api/records-client.ts'
import type { WriteKit } from '../grid/write/kit.ts'
import type { Session } from './use-auth-session.ts'
import { createWriteDesk, type WriteDesk } from './write-desk.ts'

const load = (): Promise<WriteKit> =>
  import('../grid/write/kit.ts').then(({ writeKit }) => writeKit)

/**
 * The desk of the page. Above the pages of a signed-in person: when a session ends by itself, what waits
 * goes on once the same person is signed in again. In an effect and not while drawing: what is made twice
 * would take the first one's place in the storage of the tab.
 */
export function useWriteDesk(
  client: RecordsClient,
  { state, whoIsThere }: Pick<Session, 'state' | 'whoIsThere'>,
): WriteDesk {
  const [desk] = useState(() => createWriteDesk({ client, load }))
  useEffect(
    () =>
      desk.onOver(() => {
        void whoIsThere().then(desk.goOn)
      }),
    [desk, whoIsThere],
  )
  const person = state.kind === 'signedIn' ? state.user.id : null
  useEffect(() => {
    desk.arrive(person)
  }, [desk, person])
  useEffect(
    () => () => {
      desk.stop()
    },
    [desk],
  )
  return desk
}
