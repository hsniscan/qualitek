import { useEffect } from 'react'
import type { Translate } from '../messages.ts'

/** "<page> – Qualitek"; the separator and the product name come from the messages. */
export const documentTitle = (t: Translate, page: string | null): string =>
  page === null ? t('app_title') : t('title_format', { page, app: t('app_title') })

/** Sets the tab title (WCAG 2.4.2). null leaves it to a page that knows more (the project). */
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    if (title !== null) document.title = title
  }, [title])
}
