import { useEffect } from 'react'
import type { ErrorCode } from '../api/contract.ts'
import type { Proposal } from '../api/proposals-schema.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { TableView } from '../api/views-client.ts'
import { errorText } from '../auth/FormAlert.tsx'
import type { CellContext } from '../grid/cell-value.ts'
import type { WriteStore } from '../grid/write/write-store.ts'
import { askPatiently } from '../modules/patience.ts'
import type { Lane } from '../modules/request-lane.ts'
import { useLatest } from '../modules/window-lock.ts'
import { labelText } from '../ui/show.ts'
import { windowText, type WindowKey } from './messages-windows.ts'
import { columnOf } from './proposals.ts'
import type { Ask, Unread } from './waiting-list.ts'

export interface ProposalWindowProps {
  readonly context: CellContext
  readonly records: Pick<RecordsClient, 'proposals' | 'revertOperation'>
  readonly lane: Lane
  readonly projectId: string
  readonly person: string
  /** Of the project. */
  readonly timeZone: string
  /** As the table was when it was opened. */
  readonly view: TableView
  /** What was typed in the table is saved first; null: nobody writes there. */
  readonly store: WriteStore | null
  /** Records are others than those on screen, or may be. */
  readonly onWritten: () => void
  /** Something was decided or taken back: another number waits. */
  readonly onDecided: () => void
  /** The table is not the one it was drawn from any more. */
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
  readonly onSignInAgain: () => void
  /** For Ctrl+Z (`WriteStore.bound`). */
  readonly onAccepted: (step: string, isThere: boolean) => void
  readonly onClose: () => void
}

/** In the place of what the table asks for beside its lists; before the others that wait, for somebody looks at it. */
export const asker =
  (lane: Lane): Ask =>
  (send, isWanted) =>
    askPatiently(() => lane.run(send, { isWanted, first: true }), isWanted)

const WHY: Readonly<Partial<Record<Unread, WindowKey>>> = {
  ...({ not_resumable: 'why_undone', already_reverted: 'why_undone' } as const),
  ...({ definition_changed: 'why_changed', forbidden: 'why_changed' } as const),
  ...({ not_found: 'why_changed', outdated: 'outdated' } as const),
}
export function whyText(code: Unread, { t, locale }: CellContext): string {
  const own = WHY[code]
  if (own !== undefined || code === 'outdated') return windowText(locale, own ?? 'outdated')
  return errorText(t, { code, retryAfterSeconds: null })
}

/** The session is not theirs any more. Gives how the window is closed. */
export function useSessionEnd(
  reasons: readonly (Unread | null | undefined)[],
  { onOtherPerson, onSignInAgain, onRenew, onClose }: ProposalWindowProps,
): () => void {
  const [onOther, onNew] = [useLatest(onOtherPerson), useLatest(onRenew)]
  const has = (code: Unread & (ErrorCode | 'outdated')): boolean => reasons.includes(code)
  const [isOther, isOutdated] = [has('person_changed'), has('outdated')]
  useEffect(() => {
    if (isOther) void onOther.current()
  }, [isOther, onOther])
  useEffect(() => {
    if (isOutdated) onNew.current()
  }, [isOutdated, onNew])
  const isOver = has('not_authenticated')
  return () => {
    onClose()
    if (isOver) onSignInAgain()
  }
}

export function whoText(who: Proposal['askedBy'], { locale }: CellContext): string {
  if (who === null) return windowText(locale, 'left_person')
  return 'other' in who ? windowText(locale, 'other_person') : who.name
}
export function fieldText(view: TableView, path: string, { locale }: CellContext): string {
  const column = columnOf(view, path)
  const other = windowText(locale, 'other_field')
  return column === null ? other : labelText(column.name, locale, other)
}
