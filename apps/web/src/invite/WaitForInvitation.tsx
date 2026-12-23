import { useRef, useState, type ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { copyToClipboard, type Copy } from '../ui/copy.ts'
import { PasteLink } from './PasteLink.tsx'

/** The address an invitation has to be made to, for the person to pass on. */
function OwnAddress({ t, email }: { readonly t: Translate; readonly email: string }): ReactElement {
  const addressRef = useRef<HTMLElement>(null)
  const [copy, setCopy] = useState<Copy>('none')

  const onCopy = async (): Promise<void> => {
    setCopy('none')
    const copied = await copyToClipboard(email)
    // Selected, so that it can be copied by hand.
    if (!copied && addressRef.current !== null) {
      window.getSelection()?.selectAllChildren(addressRef.current)
    }
    setCopy(copied ? 'copied' : 'failed')
  }

  return (
    <div className="own-address">
      <p className="own-address-label">{t('invite_page_wait_address_label')}</p>
      <div className="own-address-row">
        <b ref={addressRef}>{email}</b>
        <button
          type="button"
          className="button-quiet"
          onClick={() => {
            void onCopy()
          }}
        >
          {t('invite_link_copy')}
        </button>
      </div>
      <p className="field-hint">{t('invite_page_wait_address_hint')}</p>
      <p role="status" className="invite-copied" data-copy={copy}>
        {copy === 'copied' ? t('invite_page_wait_copied') : null}
        {copy === 'failed' ? t('invite_page_wait_copy_failed') : null}
      </p>
    </div>
  )
}

/**
 * What somebody can do who expects an invitation: tell the inviter the right address, and open the
 * link once it is there. The program does not list invitations by email, because it does not know
 * whether the address is theirs (decision 0013, section 5).
 */
export function WaitForInvitation({
  t,
  email,
}: {
  readonly t: Translate
  /** Null without a session: there is no address to tell yet. */
  readonly email: string | null
}): ReactElement {
  return (
    <>
      {email === null ? null : <OwnAddress t={t} email={email} />}
      <PasteLink t={t} />
    </>
  )
}
