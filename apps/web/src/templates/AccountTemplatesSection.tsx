import { useRef, useState, type ReactElement } from 'react'
import type { ApiResult } from '../api/contract.ts'
import type { AccountTemplate, TemplatesClient } from '../api/templates-client.ts'
import type { Locale, Translate } from '../messages.ts'
import { ActionButton } from '../people/parts.tsx'
import type { PageAction } from '../people/use-page-action.ts'
import type { PageVoice } from '../people/use-page-voice.ts'
import { browserTimeZone } from '../projects/TimeZoneField.tsx'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { LoadError, Placeholder } from '../ui/parts.tsx'
import { RowList } from '../ui/rows.tsx'
import { SectionCard } from '../ui/SectionCard.tsx'
import { originText } from './template-text.ts'
import { TemplateNameDialog } from './TemplateNameDialog.tsx'
import { useAccountTemplates } from './use-start-choice.ts'

const HEADING = 'account-templates-heading'

export interface AccountTemplatesSectionProps {
  readonly t: Translate
  readonly locale: Locale
  readonly client: Pick<TemplatesClient, 'accountTemplates' | 'renameTemplate' | 'removeTemplate'>
  readonly accountId: string
  /** Of the page: what was done is said at its top. */
  readonly voice: PageVoice
  readonly action: PageAction
}

interface Asked {
  readonly what: 'rename' | 'remove'
  readonly template: AccountTemplate
}

/** "Proje şablonları" of a company account, for its owner (decision 0033, "Ekranlar" 3). */
export function AccountTemplatesSection(props: AccountTemplatesSectionProps): ReactElement {
  const { t, locale, client, accountId, voice, action } = props
  const { loaded, refresh, retry } = useAccountTemplates(client, accountId, true)
  const [asked, setAsked] = useState<Asked | null>(null)
  // Takes the focus once a row has gone.
  const heading = useRef<HTMLHeadingElement>(null)
  const close = (): void => {
    setAsked(null)
  }
  const ask = (next: Asked): void => {
    voice.say(null)
    action.show(null)
    setAsked(next)
  }

  const rename = async (id: string, name: string): Promise<ApiResult<unknown>> => {
    const result = await client.renameTemplate(accountId, id, name)
    await refresh({ keep: true })
    return result
  }
  const remove = (id: string): void => {
    void action.run(async () => {
      const result = await client.removeTemplate(accountId, id)
      await refresh({ keep: true })
      // Before the answer is shown: an open dialog would keep the focus away from it.
      close()
      if (!result.ok) return result
      voice.say({ text: t('template_removed'), shown: true })
      voice.focusOn(HEADING)
      return result
    })
  }

  let body: ReactElement
  if (loaded.kind === 'loading')
    body = <Placeholder t={t} className="account-templates-placeholder" />
  else if (loaded.kind === 'error') {
    body = (
      <div className="card-note">
        <LoadError t={t} error={loaded.error} text={t('templates_unread')} onRetry={retry} />
      </div>
    )
  } else {
    body = (
      <>
        {loaded.data.length === 0 ? (
          <p className="card-note">{t('account_templates_none')}</p>
        ) : (
          <RowList>
            {loaded.data.map((template) => (
              <TemplateRow
                key={template.id}
                t={t}
                locale={locale}
                template={template}
                onAsk={ask}
              />
            ))}
          </RowList>
        )}
        <p className="card-note">{t('account_templates_note')}</p>
      </>
    )
  }

  return (
    <SectionCard
      header="strip"
      className="account-part"
      headingId={HEADING}
      headingRef={heading}
      title={t('account_templates_heading')}
    >
      {body}
      {asked?.what === 'rename' ? (
        <TemplateNameDialog
          t={t}
          title={t('template_rename_title')}
          confirmLabel={t('template_rename')}
          name={asked.template.name}
          send={(name) => rename(asked.template.id, name)}
          onDone={() => {
            close()
            voice.say({ text: t('template_renamed'), shown: true })
          }}
          onCancel={close}
        />
      ) : null}
      {asked?.what === 'remove' ? (
        <ConfirmDialog
          title={t('template_remove_title', { name: asked.template.name })}
          confirmLabel={t(action.pending ? 'template_removing' : 'template_remove')}
          cancelLabel={t('cancel')}
          pending={action.pending}
          onConfirm={() => {
            remove(asked.template.id)
          }}
          onCancel={close}
        >
          <p>{t('template_remove_text')}</p>
        </ConfirmDialog>
      ) : null}
    </SectionCard>
  )
}

function TemplateRow({
  t,
  locale,
  template,
  onAsk,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly template: AccountTemplate
  readonly onAsk: (asked: Asked) => void
}): ReactElement {
  const nameId = `template-${template.id}-name`
  return (
    <li className="template-row">
      <span className="item-row-text">
        <span id={nameId} className="item-row-name">
          {template.name}
        </span>{' '}
        <span className="item-row-detail">
          {originText(t, template, locale, browserTimeZone())}
        </span>
      </span>{' '}
      <span className="template-actions">
        <ActionButton
          kind="quiet"
          about={nameId}
          onPress={() => {
            onAsk({ what: 'rename', template })
          }}
        >
          {t('template_rename')}
        </ActionButton>{' '}
        <ActionButton
          kind="quiet"
          about={nameId}
          onPress={() => {
            onAsk({ what: 'remove', template })
          }}
        >
          {t('template_remove')}
        </ActionButton>
      </span>
    </li>
  )
}
