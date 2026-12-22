import { useId, useRef, useState, type ReactElement } from 'react'
import type { CreatedInvitation } from '../api/project-people-client.ts'
import type { Translate } from '../messages.ts'
import { SectionCard } from '../ui/SectionCard.tsx'
import { INVITE_LINK_HEADING } from './editor.ts'
import { ActionButton } from './parts.tsx'

export interface InviteLinkProps {
  readonly t: Translate
  /** Held in memory by the page and nowhere else (decision 0013, section 5). */
  readonly created: CreatedInvitation
  /** Another link is being made. */
  readonly renewing: boolean
  readonly onRenew: () => void
  readonly onClose: () => void
}

/** Selects the link, so that it can be copied by hand. */
function selectAll(field: HTMLInputElement | null): void {
  field?.focus()
  field?.select()
}

async function copyToClipboard(text: string): Promise<boolean> {
  // Missing outside https and localhost, although the type says it is always there.
  const nav: { readonly clipboard?: Pick<Clipboard, 'writeText'> } = navigator
  if (nav.clipboard === undefined) return false
  try {
    await nav.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

type Copy = 'none' | 'copied' | 'failed'

/** The finished link, shown once: after this nobody can see it again, only make another one. */
export function InviteLink(props: InviteLinkProps): ReactElement {
  const { t, created, renewing, onRenew, onClose } = props
  const { invitation, link, replaced } = created
  const headingRef = useRef<HTMLHeadingElement>(null)
  return (
    <SectionCard
      headingId={INVITE_LINK_HEADING}
      headingRef={headingRef}
      title={t('invite_link_label')}
      aside={<span className="muted">{invitation.email}</span>}
      action={
        <ActionButton kind="quiet" onPress={onClose}>
          {t('invite_link_close')}
        </ActionButton>
      }
    >
      {link === null ? (
        <>
          <p>{t('invite_link_missing')}</p>
          <ActionButton kind="primary" pending={renewing} onPress={onRenew}>
            {t(renewing ? 'invite_form_pending' : 'people_invitation_renew')}
          </ActionButton>
        </>
      ) : (
        // Keyed: "copied" is about one link.
        <LinkBox key={link} t={t} link={link} replaced={replaced} />
      )}
    </SectionCard>
  )
}

function LinkBox({
  t,
  link,
  replaced,
}: {
  readonly t: Translate
  readonly link: string
  readonly replaced: boolean
}): ReactElement {
  const id = useId()
  const noteId = `${id}-note`
  const [copy, setCopy] = useState<Copy>('none')
  const fieldRef = useRef<HTMLInputElement>(null)

  const onCopy = async (): Promise<void> => {
    setCopy('none')
    const copied = await copyToClipboard(link)
    if (!copied) selectAll(fieldRef.current)
    setCopy(copied ? 'copied' : 'failed')
  }

  return (
    <>
      <div className="invite-link">
        <div className="input-row">
          {/* No name and no autocomplete: a browser must not keep the link with its form data. */}
          <input
            ref={fieldRef}
            type="text"
            readOnly
            autoComplete="off"
            spellCheck={false}
            value={link}
            aria-label={t('invite_link_label')}
            aria-describedby={noteId}
            onFocus={(event) => {
              event.target.select()
            }}
          />
        </div>
        <ActionButton
          kind="primary"
          onPress={() => {
            void onCopy()
          }}
        >
          {t('invite_link_copy')}
        </ActionButton>
      </div>
      <p role="status" className="invite-copied" data-copy={copy}>
        {copy === 'copied' ? t('invite_link_copied') : null}
        {copy === 'failed' ? t('invite_link_copy_failed') : null}
      </p>
      <p id={noteId} className="invite-note">
        {t('invite_link_note')}
      </p>
      <p className="muted">{t('invite_link_send_hint')}</p>
      {replaced ? <p className="muted">{t('invite_link_replaced')}</p> : null}
    </>
  )
}
