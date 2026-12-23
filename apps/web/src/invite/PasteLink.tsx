import { useId, useRef, useState, type ReactElement } from 'react'
import type { Translate } from '../messages.ts'
import { navigate, PATHS } from '../routing/routing.ts'
import { openPasted } from './invite-link.ts'

/**
 * The box for an invitation link that came as a text (decision 0017, section 4). What is in it is a
 * secret: it is handed to openPasted() and to nothing else, and no part of the program keeps it, not
 * even the state of this component. The field has no name and stands in no form, or a page whose
 * script failed would send the key in an address; the browser is asked to neither remember it nor
 * send it out to have its spelling checked.
 */
export function PasteLink({ t }: { readonly t: Translate }): ReactElement {
  const id = useId()
  const wrongId = `${id}-wrong`
  // More than one line: a message is pasted whole, and a field of one line would run its lines
  // together, the next word into the key.
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const [wrong, setWrong] = useState(false)

  const open = (): void => {
    const field = fieldRef.current
    if (field === null) return
    const text = field.value
    // Emptied before anything else hears of the key.
    field.value = ''
    if (openPasted(text)) {
      navigate(PATHS.invite)
      return
    }
    field.value = text
    setWrong(true)
    field.focus()
  }

  return (
    <div className="field paste-link">
      <label htmlFor={id}>{t('invite_page_paste_label')}</label>
      <div className="paste-row">
        <div className="input-row">
          <textarea
            id={id}
            ref={fieldRef}
            rows={1}
            placeholder={t('invite_link_label')}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={wrong || undefined}
            aria-describedby={wrong ? wrongId : undefined}
            onInput={() => {
              setWrong(false)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              open()
            }}
          />
        </div>
        <button type="button" className="button-secondary" onClick={open}>
          {t('invite_page_paste_open')}
        </button>
      </div>
      <p id={wrongId} role="alert" className="field-error">
        {wrong ? t('invite_page_paste_wrong') : null}
      </p>
    </div>
  )
}
