import type { ReactElement } from 'react'
import type { Locale } from '../../messages.ts'
import { ConfirmDialog } from '../../ui/ConfirmDialog.tsx'
import { cellsText } from './messages-cells.ts'
import { ProjectLines, type KnownProjects } from './UnsavedStrip.tsx'

// Asked before what somebody typed is lost (decision 0024, section 4).

interface QuestionProps {
  readonly locale: Locale
  readonly cells: number
  readonly onStay: () => void
  readonly onLeave: () => void
}

/** On the way out of the table, with cells or new rows in it that will not be saved by themselves. */
export function LeavingTable(props: QuestionProps & { readonly rows: number }): ReactElement {
  const { locale, cells: n, rows, onStay, onLeave } = props
  const both = n === 0 ? 'rows_not_saved' : 'rows_and_cells_not_saved'
  return (
    <ConfirmDialog
      title={cellsText(locale, rows === 0 ? 'leaving_title' : both, { n, rows })}
      confirmLabel={cellsText(locale, 'leave')}
      cancelLabel={cellsText(locale, 'stay')}
      pending={false}
      onConfirm={onLeave}
      onCancel={onStay}
    >
      <p>{cellsText(locale, rows === 0 ? 'leaving_text' : 'leaving_rows_text')}</p>
    </ConfirmDialog>
  )
}

/** Signing out takes what is not saved from every tab. */
export function SigningOut(
  props: QuestionProps & {
    /** Of these cells, in other tabs. */
    readonly elsewhere: number
    /** Beside the cells: records that are still to come back from the bin. */
    readonly returning: number
    /** Of those in this one, by project. */
    readonly projects: ReadonlyMap<string, number>
    readonly known: KnownProjects
    readonly shown: string | null
    /** One of these cells was never open: what was typed for it. */
    readonly loose: string | null
  },
): ReactElement {
  const { locale, cells, elsewhere, returning, projects, known, shown, loose } = props
  const { onStay, onLeave } = props
  const comes = cellsText(locale, 'signing_out_returning', { n: returning })
  return (
    <ConfirmDialog
      title={cells === 0 ? comes : cellsText(locale, 'signing_out_title', { n: cells })}
      confirmLabel={cellsText(locale, 'leave_and_go')}
      cancelLabel={cellsText(locale, 'wait')}
      pending={false}
      onConfirm={onLeave}
      onCancel={onStay}
    >
      {cells === 0 ? null : <p>{cellsText(locale, 'signing_out_text')}</p>}
      {returning === 0 ? null : (
        <p>
          {cells === 0 ? '' : `${comes}. `}
          {cellsText(locale, 'signing_out_returning_text')}
        </p>
      )}
      {loose === null ? null : <p>{loose}</p>}
      {projects.size === 0 ? null : (
        <ul className="unsaved-lines">
          <ProjectLines {...{ locale, known, shown }} cells={[...projects]} onGo={onStay} />
        </ul>
      )}
      {elsewhere === 0 ? null : (
        <p>{cellsText(locale, 'signing_out_elsewhere', { n: elsewhere })}</p>
      )}
    </ConfirmDialog>
  )
}
