import { useEffect, useState, useSyncExternalStore, type ReactElement } from 'react'
import type { Locale, Translate } from '../messages.ts'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteKit } from '../grid/write/kit.ts'
import { guardLeaving } from '../routing/routing.ts'

export interface WriteScreenProps {
  readonly locale: Locale
  /** Null, both: nobody writes here, or not yet. */
  readonly kit: WriteKit | null
  readonly writes: CellWrites | null
  readonly onSignInAgain: () => void
  readonly onOtherPerson: () => Promise<void>
  /** The table; not shown while the session is somebody else's. */
  readonly children: ReactElement
}

const NEVER = (): (() => void) => () => undefined
const NOTHING = (): null => null

/** Around a table somebody writes in: what does not go is said over it, and nobody leaves it unasked. */
export function WriteScreen(props: WriteScreenProps): ReactElement {
  const { locale, kit, writes, onSignInAgain, onOtherPerson, children } = props
  const store = writes?.store ?? null
  const seen = useSyncExternalStore(store?.subscribe ?? NEVER, store?.seen ?? NOTHING)
  const [leaving, setLeaving] = useState<{ readonly go: () => void } | null>(null)

  useEffect(() => {
    if (store === null) return undefined
    return guardLeaving((go) => {
      // What only waits is saved wherever the person goes.
      if (store.seen().problems.length === 0) return false
      setLeaving({ go })
      return true
    })
  }, [store])

  const on =
    kit === null || store === null || seen === null ? null : { kit, said: { locale, store, seen } }
  if (on?.said.seen.halted === 'person_changed') {
    return (
      <on.kit.OtherSession
        {...on.said}
        onSignIn={onSignInAgain}
        onLeave={() => {
          void onOtherPerson()
        }}
      />
    )
  }
  // The table keeps its place when what writing takes arrives: it is not drawn anew.
  return (
    <>
      {on === null ? null : <on.kit.WriteNotes {...on.said} />}
      {children}
      {on === null || leaving === null ? null : (
        <on.kit.LeavingTable
          locale={locale}
          cells={on.said.seen.problems.reduce((sum, { cells }) => sum + cells.length, 0)}
          onStay={() => {
            setLeaving(null)
          }}
          onLeave={() => {
            const { seen: now, drop } = on.said.store
            for (const { id } of now().problems) drop(id)
            leaving.go()
          }}
        />
      )}
    </>
  )
}

/** The table is there to be read; what writing takes could not be loaded. */
export function WriteMissing({
  t,
  onRetry,
}: {
  readonly t: Translate
  readonly onRetry: () => void
}): ReactElement {
  return (
    <div role="status" className="table-note write-note">
      <p>{t('table_write_failed')}</p>
      <span className="write-note-actions">
        <button type="button" className="button-secondary" onClick={onRetry}>
          {t('retry')}
        </button>
      </span>
    </div>
  )
}
