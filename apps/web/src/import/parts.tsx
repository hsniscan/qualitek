import { useId, useState, type ReactElement, type ReactNode } from 'react'
import type { Translate } from '../messages.ts'

// What the lists of an upload are put together from.

/** Without the parts that are empty: a record that belongs to one place only. */
export const inOne = (parts: readonly string[]): string =>
  parts.filter((part) => part !== '').join(' / ')

/** The own number of the record first, and where it belongs after it, as in the table. */
export function NumberCell({
  parts,
  t,
}: {
  readonly parts: readonly string[]
  readonly t: Translate
}): ReactElement | null {
  const own = parts.at(-1) ?? ''
  return (
    <>
      <strong>{own === '' ? t('import_part_unread') : own}</strong>{' '}
      <span className="import-under">{inOne(parts.slice(0, -1))}</span>
    </>
  )
}
export function Part({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}): ReactElement | null {
  const id = useId()
  return (
    <section className="import-part" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  )
}
/** Drawn, and asked for, only once it is opened. */
export function Folded({
  title,
  children,
}: {
  readonly title: string
  readonly children: ReactNode
}): ReactElement | null {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <details
      className="import-more"
      open={isOpen}
      onToggle={(event) => {
        setIsOpen(event.currentTarget.open)
      }}
    >
      <summary>{title}</summary>
      {isOpen ? children : null}
    </details>
  )
}
