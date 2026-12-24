import { useEffect, useState, useSyncExternalStore, type ReactElement, type RefObject } from 'react'
import type { Locale, Translate } from '../messages.ts'
import { lostText } from '../grid/use-writing.tsx'
import type { CellWrites } from '../grid/write/cell-writes.ts'
import type { WriteKit } from '../grid/write/kit.ts'
import type { TypedEarly } from '../grid/writing.ts'
import { guardLeaving } from '../routing/routing.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'

export interface WriteScreenProps {
  readonly t: Translate
  readonly locale: Locale
  /** Null, both: nobody writes here, or not yet. */
  readonly kit: WriteKit | null
  readonly writes: CellWrites | null
  /** What was typed in the table and is in no cell: nothing else knows of it. */
  readonly looseRef: RefObject<TypedEarly | null>
  readonly onSignInAgain: () => void
  readonly onOtherPerson: () => Promise<void>
  /** The table; not shown while the session is somebody else's. */
  readonly children: ReactElement
}

interface Leaving {
  readonly go: () => void
  readonly loose: TypedEarly | null
}

const NEVER = (): (() => void) => () => undefined
const NOTHING = (): null => null

/** Around a table somebody writes in: what does not go is said over it, and nobody leaves it unasked. */
export function WriteScreen(props: WriteScreenProps): ReactElement {
  const { t, locale, kit, writes, looseRef, onSignInAgain, onOtherPerson, children } = props
  const store = writes?.store ?? null
  const seen = useSyncExternalStore(store?.subscribe ?? NEVER, store?.seen ?? NOTHING)
  const [leaving, setLeaving] = useState<Leaving | null>(null)

  useEffect(() => {
    const askFirst = (event: Event): void => {
      if (looseRef.current !== null) event.preventDefault()
    }
    window.addEventListener('beforeunload', askFirst)
    const stop = guardLeaving((go) => {
      const loose = looseRef.current
      // What only waits to be saved is saved wherever the person goes.
      const now = store?.seen()
      const isLost = now !== undefined && now.problems.length + now.halfRows.size > 0
      if (loose === null && !isLost) return false
      setLeaving({ go, loose })
      return true
    })
    return () => {
      window.removeEventListener('beforeunload', askFirst)
      stop()
    }
  }, [store, looseRef])

  const onStay = (): void => {
    setLeaving(null)
  }
  const onLeave = (): void => {
    // What was to be looked up beside one of them is a problem of its own once that is dropped.
    for (const record of store?.seen().halfRows ?? []) store?.discard(record)
    while (store !== null && store.seen().problems.length > 0)
      for (const { id } of store.seen().problems) store.drop(id)
    looseRef.current = null
    leaving?.go()
  }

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
  // With those that wait for one of them to be put right.
  const cells =
    on?.said.seen.problems
      .filter(({ record }) => !on.said.seen.halfRows.has(record))
      .reduce((sum, one) => sum + one.cells.length, on.said.seen.heldUp) ?? 0
  const rows = on?.said.seen.halfRows.size ?? 0
  // The table keeps its place when what writing takes arrives: it is not drawn anew.
  return (
    <>
      {on === null ? null : <on.kit.WriteNotes {...on.said} />}
      {children}
      {leaving === null ? null : on !== null && cells + rows > 0 ? (
        <on.kit.LeavingTable
          {...{ locale, rows, onStay, onLeave }}
          cells={cells + (leaving.loose === null ? 0 : 1)}
        />
      ) : leaving.loose === null ? null : (
        <ConfirmDialog
          title={t('table_leaving_title')}
          confirmLabel={t('table_leaving_leave')}
          cancelLabel={t('table_leaving_stay')}
          pending={false}
          onConfirm={onLeave}
          onCancel={onStay}
        >
          <p>{lostText({ t, locale }, { ...leaving.loose, isClosed: false })}</p>
          <p>{t('table_leaving_text')}</p>
        </ConfirmDialog>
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
