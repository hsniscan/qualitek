import { useEffect, useRef, type ReactElement } from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { BackLink } from '../projects/BackLink.tsx'
import { PageHeader } from '../ui/parts.tsx'

/**
 * In place of a page of a company account that was closed: by another owner meanwhile, or by the person
 * themselves when the answer was lost. What had the focus may have gone with the page: it comes here.
 */
export function AccountClosedNote({
  t,
  name,
}: {
  readonly t: Translate
  readonly name: string
}): ReactElement {
  const alertRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (document.activeElement === document.body) alertRef.current?.focus()
  }, [])
  return (
    <>
      <PageHeader title={name} />
      <AlertBox lines={[t('account_page_closed')]} alertRef={alertRef} />
      <BackLink t={t} />
    </>
  )
}
