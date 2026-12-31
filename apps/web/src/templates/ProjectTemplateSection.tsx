import { useCallback, useState, type ReactElement } from 'react'
import type { ProjectView } from '../api/projects-client.ts'
import type { TemplatesClient } from '../api/templates-client.ts'
import type { ErrorWording } from '../auth/FormAlert.tsx'
import type { Locale, Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import { isClosed, useLoaded } from '../people/use-loaded.ts'
import type { PageVoice } from '../people/use-page-voice.ts'
import { useRequestId } from '../projects/form-support.ts'
import { UNANSWERED } from '../projects/use-setup.ts'
import { LoadError } from '../ui/parts.tsx'
import { ItemRow, RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { savedText } from './template-text.ts'
import { TemplateNameDialog } from './TemplateNameDialog.tsx'

const LIST_HEADING = 'project-templates-heading'
const WORDING: ErrorWording = {
  project_archived: 'template_save_archived',
  not_found: 'template_save_not_found',
}

export interface ProjectTemplateSectionProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: Pick<TemplatesClient, 'projectTemplates' | 'saveTemplate'>
  readonly project: ProjectView['project']
  /** The owner starts projects with a template; anybody else is told so. */
  readonly isOwner: boolean
  readonly voice: PageVoice
}

/**
 * "Firma şablonu" in the project settings (decision 0033, "Ekranlar" 1 and 2): saves the setup of this project in its
 * company account, and names what was saved from here. For whoever may change the roles; the server decides (rule 6).
 */
export function ProjectTemplateSection(props: ProjectTemplateSectionProps): ReactElement {
  const { t, locale, client, project, isOwner, voice } = props
  const load = useCallback(() => client.projectTemplates(project.id), [client, project.id])
  const { loaded, refresh, retry } = useLoaded(load)
  // Kept while the window is closed: after a lost answer the same name is the same template, not a second one.
  const requestId = useRequestId()
  const [isAsked, setIsAsked] = useState(false)

  const send = async (name: string): ReturnType<TemplatesClient['saveTemplate']> => {
    const id = requestId.current(name)
    const result = await client.saveTemplate(project.id, { id, name })
    if (result.ok || result.error.code === 'conflict') requestId.renew()
    const fresh = await refresh({ keep: true })
    if (result.ok || !UNANSWERED.has(result.error.code)) return result
    // Only the answer was lost when the list has it: sent again under another name it would be a second template.
    if (fresh?.ok !== true || !fresh.data.some((template) => template.id === id)) return result
    requestId.renew()
    return { ok: true, data: null }
  }

  return (
    <SectionCard
      headingId="project-template-heading"
      title={t('template_heading')}
      action={
        project.status === 'archived' ? null : (
          <ActionButton
            kind="secondary"
            onPress={() => {
              voice.say(null)
              setIsAsked(true)
            }}
          >
            {t('template_save_open')}
          </ActionButton>
        )
      }
    >
      <p>{t('template_about')}</p>
      <p className="muted">{t('template_about_without')}</p>
      {isOwner ? null : <p className="muted">{t('template_about_owner')}</p>}
      {loaded.kind === 'error' && !isClosed(loaded.error.code) ? (
        <LoadError t={t} error={loaded.error} text={t('templates_unread')} onRetry={retry} />
      ) : null}
      {loaded.kind === 'ready' && loaded.data.length > 0 ? (
        <>
          <h3 id={LIST_HEADING}>{t('template_saved_here')}</h3>
          <RowList className="template-list">
            {loaded.data.map((template) => (
              <ItemRow
                key={template.id}
                name={template.name}
                detail={savedText(t, template, locale, project.timezone)}
              />
            ))}
          </RowList>
        </>
      ) : null}
      {isAsked ? (
        <TemplateNameDialog
          t={t}
          title={t('template_save_open')}
          confirmLabel={t('template_save')}
          name=""
          send={send}
          wording={WORDING}
          onDone={() => {
            setIsAsked(false)
            voice.say({ text: t('template_saved'), shown: true })
          }}
          onCancel={() => {
            setIsAsked(false)
          }}
        >
          <p>
            <strong>{t('template_with')}</strong> {t('template_with_list')}
          </p>
          <p>
            <strong>{t('template_without')}</strong> {t('template_without_list')}
          </p>
          <p className="warning">{t('template_names_warning')}</p>
        </TemplateNameDialog>
      ) : null}
    </SectionCard>
  )
}
