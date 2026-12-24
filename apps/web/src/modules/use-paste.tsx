import { useEffect, useState, type ReactElement } from 'react'
import type { TableView } from '../api/views-client.ts'
import { canPaste } from '../grid/paste/can-paste.ts'
import type { PasteDialog } from '../grid/paste/PasteDialog.tsx'
import type { Locale, Translate } from '../messages.ts'

export interface PasteProps {
  readonly t: Translate
  readonly locale: Locale
  readonly projectId: string
  readonly person: string
  readonly view: TableView
}

export interface Paste {
  /** Over the table; null: this person writes nothing in it, or its records have no number. */
  readonly action: ReactElement | null
  /** The window, while it is open. */
  readonly window: ReactElement | null
}

type PasteWindow = typeof PasteDialog
/** What reads a worksheet comes with the window, not with the first page. */
const loadWindow = (): Promise<PasteWindow> =>
  import('../grid/paste/PasteDialog.tsx').then((loaded) => loaded.PasteDialog)

/** Pasting a part of a worksheet into a table (decision 0027). As yet it only shows how it would be read. */
export function usePaste(props: PasteProps): Paste {
  const { t, view } = props
  const isOffered = canPaste(view)
  const [Window, setWindow] = useState<PasteWindow | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [hasFailed, setHasFailed] = useState(false)

  // Before it is pressed, so that it opens at once.
  useEffect(() => {
    if (!isOffered) return
    loadWindow().then(
      (loaded) => {
        setWindow(() => loaded)
      },
      // said when it is pressed
      () => undefined,
    )
  }, [isOffered])

  if (!isOffered) return { action: null, window: null }

  const open = (): void => {
    setHasFailed(false)
    setIsOpen(true)
    if (Window !== null) return
    loadWindow().then(
      (loaded) => {
        setWindow(() => loaded)
      },
      () => {
        setIsOpen(false)
        setHasFailed(true)
      },
    )
  }
  return {
    action: (
      <>
        {hasFailed ? <p role="alert">{t('table_add_failed')}</p> : null}
        <button type="button" className="button-secondary grid-paste" onClick={open}>
          {t('grid_paste')}
        </button>
      </>
    ),
    window:
      isOpen && Window !== null ? (
        <Window
          {...props}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      ) : null,
  }
}
