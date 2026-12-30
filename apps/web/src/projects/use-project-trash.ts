import { useCallback, useState } from 'react'
import type { DeletedProject, ProjectsClient, ProjectSummary } from '../api/projects-client.ts'
import type { ErrorWording } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { usePageAction, type PageAction } from '../people/use-page-action.ts'
import { usePageVoice, type PageVoice } from '../people/use-page-voice.ts'
import type { WriteDesk } from '../session/write-desk.ts'
import { formatMoment } from '../ui/show.ts'
import type { AccountsStore } from './use-accounts.ts'

/** What the two actions need; the list is read again after each of them. */
export type TrashClient = Pick<ProjectsClient, 'deleteProject' | 'restoreProject' | 'deleteDemo'>

export interface ProjectTrash {
  readonly voice: PageVoice
  readonly action: PageAction
  /** The project whose deletion is being asked about. */
  readonly asked: ProjectSummary | null
  readonly ask: (project: ProjectSummary | null) => void
  /** `written`: the name as the person wrote it. */
  readonly remove: (accountId: string, project: ProjectSummary, written: string) => void
  /** For good: the demo project cannot be opened again. */
  readonly removeDemo: (accountId: string, project: ProjectSummary) => void
  readonly restore: (project: DeletedProject) => void
}

export interface ProjectTrashOptions {
  readonly t: Translate
  readonly locale: Locale
  readonly client: TrashClient
  readonly store: AccountsStore
  readonly desk: Pick<WriteDesk, 'drop'>
  /** Whatever else on the page names the projects. */
  readonly onChanged?: () => void
}

/** Opening a project again says of the room and not of a new project. */
export const TRASH_WORDING: ErrorWording = { limit_reached: 'project_restore_no_room' }

export const DELETED_HEADING = 'deleted-projects-heading'
/** Of the card with the projects of a company account. */
export const ACCOUNT_PROJECTS_HEADING = 'account-projects-heading'
export const projectNameId = (projectId: string): string => `project-${projectId}-name`

/** Deleting a project and opening it again, from any page that lists them (decision 0026). */
export function useProjectTrash(options: ProjectTrashOptions): ProjectTrash {
  const { t, locale, client, store, desk, onChanged } = options
  const voice = usePageVoice()
  const action = usePageAction()
  const [asked, ask] = useState<ProjectSummary | null>(null)
  const { say, focusOn } = voice
  const { run } = action
  const { refresh } = store

  const changed = useCallback(async (): Promise<void> => {
    onChanged?.()
    await refresh()
  }, [onChanged, refresh])

  const remove = useCallback<ProjectTrash['remove']>(
    (accountId, project, written) => {
      say(null)
      void run(async () => {
        const result = await client.deleteProject(accountId, project.id, written)
        if (result.ok) await changed()
        // Before the answer is shown: an open dialog would keep focus away from it.
        ask(null)
        if (!result.ok) return result
        const when = formatMoment(result.data.restoreUntil, locale, project.timezone)
        say({ text: t('project_delete_done', { name: project.name, when }), shown: true })
        focusOn(DELETED_HEADING)
        return result
      })
    },
    [client, changed, locale, run, say, focusOn, t],
  )

  const removeDemo = useCallback<ProjectTrash['removeDemo']>(
    (accountId, project) => {
      say(null)
      void run(async () => {
        const result = await client.deleteDemo(accountId, project.id)
        // Somebody else, or the same request before its answer was lost, has deleted it.
        const isGone = result.ok || result.error.code === 'not_found'
        if (isGone) {
          desk.drop(project.id)
          await changed()
        }
        ask(null)
        if (!isGone) return result
        say({ text: t('demo_delete_done'), shown: true })
        focusOn(ACCOUNT_PROJECTS_HEADING)
        return { ok: true, data: null }
      })
    },
    [client, desk, changed, run, say, focusOn, t],
  )

  const restore = useCallback<ProjectTrash['restore']>(
    (project) => {
      say(null)
      void run(async () => {
        const result = await client.restoreProject(project.accountId, project.id)
        if (!result.ok) return result
        await changed()
        const { name, code } = project
        const without = result.data.codeDropped && code !== null
        say({
          text: without
            ? t('project_restore_done_without_code', { name, code })
            : t('project_restore_done', { name }),
          shown: true,
        })
        // An archived one is behind a closed heading and not drawn: then the card it is in.
        focusOn(projectNameId(project.id), ACCOUNT_PROJECTS_HEADING)
        return result
      })
    },
    [client, changed, run, say, focusOn, t],
  )

  return { voice, action, asked, ask, remove, removeDemo, restore }
}
