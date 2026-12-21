import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ApiError, ApiResult, ErrorCode, FormField } from '../api/contract.ts'
import type { CatalogPackage, InstallState } from '../api/install-client.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import { useAuthForm, type AuthForm } from '../auth/use-auth-form.ts'
import { FORM_TIMING, useRequestId, type RequestId } from './form-support.ts'
import { checkPackages } from './package-selection.ts'
import type { RefreshProject } from './use-project.ts'

// Installing packages into a project and undoing that, from the project page (decision 0012,
// sections 3, 5 and 9). One request at a time; after every answer that may mean the project has
// changed, the project is read again and the page shows what is really there.

/** An installation that did not succeed in the new project form, handed to the project page. */
export interface InstallAttempt {
  readonly projectId: string
  /** Sent again by a retry, so a request that did reach the server is not a second install. */
  readonly id: string
  readonly packages: readonly string[]
  /** The packages the form offered, for their names until the page has its own list. */
  readonly offered: readonly CatalogPackage[]
  readonly error: ApiError
}

/** The request was refused as it stands: the project is as it was. */
const PROJECT_UNTOUCHED: ReadonlySet<ErrorCode> = new Set([
  'validation_failed',
  'install_rejected',
  'rate_limited',
  'not_authenticated',
])
/** No readable answer: the request may have done its work all the same. */
const UNANSWERED: ReadonlySet<ErrorCode> = new Set(['network_error', 'unknown_error'])
/** The server knows this id as something else, or as undone: it can never succeed again. */
const ID_SPENT: ReadonlySet<ErrorCode> = new Set([
  'conflict',
  'install_reverted',
  'already_reverted',
])

const ORDER: readonly FormField[] = ['packages']
const DONE: ApiResult<null> = { ok: true, data: null }

/** "Not found" cannot be said about a project that is on screen: something in it has changed. */
const visible = (error: ApiError, instead: ErrorCode): ApiError =>
  error.code === 'not_found' ? { ...error, code: instead } : error

/** The failure to show on arrival; none when the installation did go through after all. */
function openError(attempt: InstallAttempt | null, view: ProjectView): ApiError | null {
  if (attempt === null) return null
  const landed = UNANSWERED.has(attempt.error.code) && view.install?.id === attempt.id
  return landed ? null : visible(attempt.error, 'state_changed')
}

export interface SetupOptions {
  readonly client: ProjectsClient
  readonly view: ProjectView
  readonly refresh: RefreshProject
  readonly attempt: InstallAttempt | null
  /** An install or a revert went through: the attempt is history. */
  readonly onDone: () => void
  /** The project list may be out of date. */
  readonly onChanged: () => void
}

export interface Setup {
  readonly form: AuthForm
  /** The failure the page opened with; null when it came without one. */
  readonly arrival: ApiError | null
  /** The heading of the section on screen; takes focus once an action has gone through. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>
  readonly install: (packages: readonly string[]) => void
  readonly confirming: boolean
  readonly setConfirming: (open: boolean) => void
  readonly revert: (install: InstallState) => void
}

export function useSetup(options: SetupOptions): Setup {
  const { client, view, refresh, attempt, onDone, onChanged } = options
  const projectId = view.project.id
  const [arrival] = useState(() => openError(attempt, view))
  const form = useAuthForm(ORDER, FORM_TIMING, arrival)
  // Only an installation that may still have to be made keeps its id: one that is done, or that
  // the server has answered for good, would be refused.
  const repeatable = arrival !== null && !ID_SPENT.has(arrival.code)
  const installId = useRequestId(repeatable ? attempt?.id : undefined)
  const revertId = useRequestId()
  const [confirming, setConfirming] = useState(false)
  const [completed, setCompleted] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (completed > 0) headingRef.current?.focus()
  }, [completed])

  /** Brings the page up to date, then says how the action ended. */
  const settle = async (
    result: ApiResult<unknown>,
    requestId: RequestId,
    /** What "not found" means when the project itself is still there. */
    notFound: ErrorCode,
    wentThrough: (fresh: ProjectView) => boolean,
  ): Promise<ApiResult<null>> => {
    if (result.ok) {
      requestId.renew()
      onChanged()
      await refresh({ keep: false })
      return DONE
    }
    const { code } = result.error
    if (ID_SPENT.has(code)) requestId.renew()
    if (PROJECT_UNTOUCHED.has(code)) return result
    onChanged()
    const fresh = await refresh({ keep: true })
    if (fresh === null) return result
    if (!UNANSWERED.has(code) || !wentThrough(fresh)) {
      return { ok: false, error: visible(result.error, notFound) }
    }
    requestId.renew()
    return DONE
  }

  const succeeded = (): void => {
    onDone()
    setCompleted((count) => count + 1)
  }

  const install = (packages: readonly string[]): void => {
    void form.run(
      checkPackages(packages),
      async () => {
        const id = installId.current()
        const result = await client.install(projectId, { id, packages })
        return settle(result, installId, 'state_changed', (fresh) => fresh.install?.id === id)
      },
      succeeded,
    )
  }

  const revert = (current: InstallState): void => {
    void form.run(
      [],
      async () => {
        const id = revertId.current(current.id)
        const result = await client.revertInstall(projectId, { id, installId: current.id })
        const settled = await settle(
          result,
          revertId,
          'install_not_current',
          (fresh) => fresh.project.setupPending,
        )
        // Before the answer is shown: an open dialog would keep focus away from the message.
        setConfirming(false)
        return settled
      },
      succeeded,
    )
  }

  return { form, arrival, headingRef, install, confirming, setConfirming, revert }
}
