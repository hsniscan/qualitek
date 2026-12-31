import type { ReactElement, ReactNode } from 'react'
import type { ApiError } from '../api/contract.ts'
import { errorText } from '../auth/FormAlert.tsx'
import type { Translate } from '../messages.ts'
import { followLink } from '../routing/routing.ts'
import { leaveFocusAtHeading, PageHeading } from './page-heading.tsx'

// Small shared pieces of the signed-in pages (docs/07 "Ortak bileşenler"): page header, status
// label, link that looks like a button, reserved loading block, load error with retry.

export interface PageHeaderProps {
  readonly title: string
  /** Beside the title: a status label. */
  readonly status?: ReactNode
  /** One action on the right (wraps under the title on a narrow screen). */
  readonly action?: ReactNode
}

export function PageHeader({ title, status, action }: PageHeaderProps): ReactElement {
  return (
    <div className="page-header">
      <div className="page-title">
        <PageHeading>{title}</PageHeading>
        {status}
      </div>
      {action}
    </div>
  )
}

export type Tone = 'neutral' | 'pending' | 'ok' | 'error'

/** Status is always a word; the colour only repeats it (docs/07 "Ölçüler"). */
export function StatusTag({
  tone,
  children,
}: {
  readonly tone: Tone
  readonly children: ReactNode
}): ReactElement {
  const className = `tag tag-${tone}`
  return <span className={className}>{children}</span>
}

export interface LinkButtonProps {
  readonly href: string
  /** "quiet" is for a link repeated on every row. */
  readonly kind: 'primary' | 'secondary' | 'quiet'
  /** Before the text, from ui/icons.tsx. */
  readonly icon?: ReactNode
  /** Id of what the link is about (a name in the row), read out after its own text. */
  readonly about?: string
  readonly children: ReactNode
}

/** Navigation that looks like a button: it moves to another page, so it stays a link. */
export function LinkButton({ href, kind, icon, about, children }: LinkButtonProps): ReactElement {
  const className = `button-${kind} button-link`
  return (
    <a href={href} className={className} aria-describedby={about} onClick={followLink}>
      {icon}
      {children}
    </a>
  )
}

/** Keeps the space of what is loading, so nothing jumps when it arrives. */
export function Placeholder({
  t,
  className,
}: {
  readonly t: Translate
  readonly className: string
}): ReactElement {
  return (
    <div className={className} aria-busy="true">
      <span className="visually-hidden">{t('loading')}</span>
    </div>
  )
}

export interface LoadErrorProps {
  readonly t: Translate
  readonly error: ApiError
  /** What could not be read, where the page shows more than that; instead of the reason. */
  readonly text?: string
  readonly onRetry: () => void
}

export function LoadError({ t, error, text, onRetry }: LoadErrorProps): ReactElement {
  return (
    <div className="load-error">
      <div role="alert" className="alert">
        {text ?? errorText(t, error)}
      </div>
      <button
        type="button"
        className="button-secondary"
        onClick={(event) => {
          leaveFocusAtHeading(event.currentTarget)
          onRetry()
        }}
      >
        {t('retry')}
      </button>
    </div>
  )
}
