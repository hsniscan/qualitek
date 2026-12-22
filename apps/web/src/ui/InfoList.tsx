import type { ReactElement, ReactNode } from 'react'
import type { Translate } from '../messages.ts'

export interface InfoItem {
  readonly term: string
  /** Null when there is nothing: the list says so in words, never with a dash. */
  readonly value: ReactNode
}

/** Facts about one thing, side by side: up to three columns, one on a phone. */
export function InfoList({
  t,
  items,
}: {
  readonly t: Translate
  readonly items: readonly InfoItem[]
}): ReactElement {
  return (
    <dl className="card info-list">
      {items.map(({ term, value }) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value ?? <span className="info-missing">{t('not_specified')}</span>}</dd>
        </div>
      ))}
    </dl>
  )
}
