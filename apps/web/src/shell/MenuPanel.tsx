import { useEffect, useLayoutEffect, useRef, type ReactElement } from 'react'
import { FormAlert } from '../auth/FormAlert.tsx'
import { CloseIcon } from '../ui/icons.tsx'
import { ProjectMenu, type ProjectMenuProps } from './ProjectMenu.tsx'

/** From this width on the menu stands beside the page (shell.css). */
const WIDE = '(width >= 900px)'

export interface MenuPanelProps extends ProjectMenuProps {
  readonly onClose: () => void
}

/**
 * The menu over the whole screen of a phone; open for as long as it is rendered. The browser's own
 * modal dialog keeps the keyboard in it, holds the page behind it still and closes on Escape.
 */
export function MenuPanel({ onClose, ...menu }: MenuPanelProps): ReactElement {
  const { t, signOut } = menu
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  // A layout effect: closing gives the focus back before the heading of a new page takes it.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])

  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  // Turned to a wide window the menu is beside the page, and the panel would only cover it.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const wide = window.matchMedia(WIDE)
    const onWidth = (): void => {
      if (wide.matches) onClose()
    }
    wide.addEventListener('change', onWidth)
    return () => {
      wide.removeEventListener('change', onWidth)
    }
  }, [onClose])

  return (
    <dialog
      ref={dialogRef}
      className="menu-panel"
      aria-label={t('menu_open')}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A browser may close it anyway (Escape pressed twice): the page must know it is gone.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose()
      }}
      // A link that was followed, also the one of the page that is open already.
      onClick={(event) => {
        if (event.defaultPrevented) onClose()
      }}
    >
      <ProjectMenu
        {...menu}
        corner={
          <button
            ref={closeRef}
            type="button"
            className="button-frame button-icon"
            aria-label={t('menu_close')}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        }
      />
      {/* Here too: the page behind the panel cannot be read while it is open. */}
      <FormAlert t={t} error={signOut.error} />
    </dialog>
  )
}
