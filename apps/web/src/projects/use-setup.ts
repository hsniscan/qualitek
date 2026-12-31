import { useEffect, useRef, useState } from 'react'
import type { ApiError, ApiResult, ErrorCode, FormField } from '../api/contract.ts'
import type { CatalogPackage, InstallState } from '../api/install-client.ts'
import type { ProjectsClient, ProjectView } from '../api/projects-client.ts'
import { useAuthForm, type AuthForm } from '../auth/use-auth-form.ts'
import { FORM_TIMING, useRequestId, type RequestId } from './form-support.ts'
import { checkPlan, sendPlan, type StartPlan } from '../templates/start-plan.ts'
import type { RefreshProject } from './use-project.ts'

// Installing packages or a template into a project and undoing that, from the pages of the project (decision 0012,
// sections 3, 5 and 9; decision 0033, section 4). One request at a time; after every answer that may mean the project has
// changed, the project is read again and the page shows what is really there.

/** An installation that did not succeed in the new project form, handed to the project's page. */
export interface InstallAttempt {
  readonly projectId: string
  /** Sent again by a retry, so a request that did reach the server is not a second install. */
  readonly id: string
  readonly plan: StartPlan
  /** The packages the form offered, for their names until the page has its own list. */
  readonly offered: readonly CatalogPackage[]
  readonly error: ApiError
}

/**
 * What has just been done to a project, for the page the person is brought to: kept in memory only,
 * never in the address or its history (decision 0017, section 2).
 */
export type Arrival =
  | {
      readonly kind: 'installed' | 'reverted'
      readonly projectId: string
      /** With a template of the company account and not with packages. */
      readonly fromTemplate?: boolean
    }
  | {
      readonly kind: 'installFailed'
      readonly projectId: string
      readonly attempt: InstallAttempt
    }

/** The request was refused as it stands: the project is as it was. */
const PROJECT_UNTOUCHED: ReadonlySet<ErrorCode> = new Set([
  'validation_failed',
  'install_rejected',
  'template_rejected',
  'template_gone',
  'rate_limited',
  'not_authenticated',
])
/** No readable answer: the request may have done its work all the same. */
export const UNANSWERED: ReadonlySet<ErrorCode> = new Set(['network_error', 'unknown_error'])
/** The server knows this id as something else, or as undone: it can never succeed again. */
const ID_SPENT: ReadonlySet<ErrorCode> = new Set([
  'conflict',
  'install_reverted',
  'already_reverted',
])

const ORDER: readonly FormField[] = ['packages', 'templateId']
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
  /** It went through, though what became of the project may not have been read yet. */
  readonly onDone: (what: 'installed' | 'reverted', fromTemplate: boolean) => void
  /** The project list may be out of date. */
  readonly onChanged: () => void
}

export interface Setup {
  readonly form: AuthForm
  /** The failure the page opened with; null when it came without one. */
  readonly openedWith: ApiError | null
  readonly install: (plan: StartPlan) => void
  readonly confirming: boolean
  readonly setConfirming: (open: boolean) => void
  readonly revert: (install: InstallState) => void
}

export function useSetup(options: SetupOptions): Setup {
  const { client, view, refresh, attempt, onDone, onChanged } = options
  const projectId = view.project.id
  const [openedWith] = useState(() => openError(attempt, view))
  const form = useAuthForm(ORDER, FORM_TIMING, openedWith)
  // Only an installation that may still have to be made keeps its id: one that is done, or that
  // the server has answered for good, would be refused.
  const repeatable = openedWith !== null && !ID_SPENT.has(openedWith.code)
  const installId = useRequestId(repeatable ? attempt?.id : undefined)
  const revertId = useRequestId()
  const [confirming, setConfirming] = useState(false)
  // Who has gone to another page meanwhile is not told there what was done here.
  const onScreen = useRef(true)
  useEffect(() => {
    onScreen.current = true
    return () => {
      onScreen.current = false
    }
  }, [])

  /** Brings the page up to date, then says how the action ended. */
  const settle = async (
    what: 'installed' | 'reverted',
    result: ApiResult<unknown>,
    requestId: RequestId,
    /** What "not found" means when the project itself is still there. */
    notFound: ErrorCode,
    wentThrough: (fresh: ProjectView) => boolean,
    fromTemplate = false,
  ): Promise<ApiResult<null>> => {
    const done = (): void => {
      requestId.renew()
      if (onScreen.current) onDone(what, fromTemplate)
    }
    if (result.ok) {
      done()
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
    done()
    return DONE
  }
  const nothingMore = (): void => undefined

  const install = (plan: StartPlan): void => {
    void form.run(
      checkPlan(plan),
      async () => {
        const id = installId.current()
        const result = await sendPlan(client, projectId, id, plan)
        return settle(
          'installed',
          result,
          installId,
          'state_changed',
          (fresh) => fresh.install?.id === id,
          plan.kind === 'template',
        )
      },
      nothingMore,
    )
  }

  const revert = (current: InstallState): void => {
    void form.run(
      [],
      async () => {
        const id = revertId.current(current.id)
        const result = await client.revertInstall(projectId, { id, installId: current.id })
        const settled = await settle(
          'reverted',
          result,
          revertId,
          'install_not_current',
          (fresh) => fresh.project.setupPending,
        )
        // Before the answer is shown: an open dialog would keep focus away from the message.
        setConfirming(false)
        return settled
      },
      nothingMore,
    )
  }

  return { form, openedWith, install, confirming, setConfirming, revert }
}
