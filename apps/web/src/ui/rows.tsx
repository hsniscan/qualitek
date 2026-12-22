import type { ReactElement, ReactNode } from 'react'
import { followLink } from '../routing/routing.ts'
import { ChevronRightIcon } from './icons.tsx'

// Rows of a card: things to open (LinkRow) and things to read (ItemRow). Both are list items and
// belong in a RowList.

export function RowList({
  className,
  children,
}: {
  readonly className?: string
  readonly children: ReactNode
}): ReactElement {
  return (
    <ul className={className === undefined ? 'row-list' : `row-list ${className}`}>{children}</ul>
  )
}

export interface LinkRowProps {
  readonly href: string
  readonly name: string
  readonly className?: string
  /** The cells after the name. They are read out as plain text, after the link. */
  readonly children?: ReactNode
}

/**
 * A row that opens a page. The whole row can be pressed, but the only link is the name: styles
 * stretch it over the row, so a screen reader and the Tab key meet one link per row.
 */
export function LinkRow({ href, name, className, children }: LinkRowProps): ReactElement {
  return (
    <li className={className === undefined ? 'link-row' : `link-row ${className}`}>
      <a className="link-row-name" href={href} title={name} onClick={followLink}>
        {name}
      </a>{' '}
      <span className="link-row-cells">{children}</span>
      <span className="link-row-go">
        <ChevronRightIcon />
      </span>
    </li>
  )
}

export interface ItemRowProps {
  /** An IconTile, or a person's initials. */
  readonly icon?: ReactNode
  readonly name: ReactNode
  /** A quieter line under the name. */
  readonly detail?: ReactNode
  /** On the right: a status label, a version, a button. */
  readonly aside?: ReactNode
}

/** A row to read: what it is on the left, what is to be said about it on the right. */
export function ItemRow({ icon, name, detail, aside }: ItemRowProps): ReactElement {
  return (
    <li className="item-row">
      {icon}
      <span className="item-row-text">
        <span className="item-row-name">{name}</span>{' '}
        {detail === undefined ? null : <span className="item-row-detail">{detail}</span>}
      </span>{' '}
      {aside}
    </li>
  )
}

/** A small tinted square with an icon in it. "pending" is the only yellow a waiting card needs. */
export function IconTile({
  tone = 'accent',
  children,
}: {
  readonly tone?: 'accent' | 'pending'
  readonly children: ReactNode
}): ReactElement {
  const className = `icon-tile icon-tile-${tone}`
  return <span className={className}>{children}</span>
}
