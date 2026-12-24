// On whose behalf a request is made (decision 0024 §4): the cookie is of all tabs, what waits in one of them is of
// one person. Asked before the project is opened: somebody who is no member of it, or may not read the type, would
// otherwise be told that it is not there, and the tab would say so of what the first person typed. It says nothing
// of the project: only the session and the request are looked at.
import type { BeforeResult } from '../projects/route-spec.ts'
import { wholeError } from './write-outcomes.ts'

interface Asked {
  readonly userId: string
  /** Of a request that writes nothing it may be missing. */
  readonly input: { readonly person?: string | undefined }
}

export const samePerson = ({ userId, input: { person } }: Asked): BeforeResult<undefined> =>
  Promise.resolve(
    person === undefined || person === userId
      ? { ok: true, value: undefined }
      : { ok: false, reply: wholeError('person_changed') },
  )
