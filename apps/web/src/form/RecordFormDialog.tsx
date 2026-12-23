import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import type { Locale } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { labelText } from '../ui/show.ts'
import { canSay, sayDraft } from './draft.ts'
import { FormSections } from './FormSections.tsx'
import { partId } from './ids.ts'
import { formText, type FormMessageKey } from './messages-form.ts'
import type { FormDefinition } from './types.ts'
import { useRecordForm, type FocusOn, type SaveRecord } from './use-record-form.ts'
import { saveText } from './value-reader.ts'

export interface RecordFormDialogProps {
  readonly locale: Locale
  readonly form: FormDefinition
  /** Sends one record; the page refreshes what it shows once this says `ok`. */
  readonly save: SaveRecord
  readonly onClose: () => void
}

const BOXES = 'input, select, textarea, .form-list-button'
const WRONG = '[aria-invalid="true"], .form-list-wrong'

function moveFocus(sheet: HTMLElement, focus: FocusOn): void {
  const find = (selector: string): HTMLElement | null => sheet.querySelector(selector)
  switch (focus.at) {
    case 'start':
      find(BOXES)?.focus()
      return
    case 'section':
      find(`[data-section="${String(focus.index)}"]`)
        ?.querySelector<HTMLElement>(BOXES)
        ?.focus()
      return
    case 'problem':
      ;(find(WRONG) ?? find('[role="alert"]'))?.focus()
  }
}

/**
 * The window a record is added in, drawn from its definition alone; open for as long as it is rendered.
 * What was typed is not lost without a question: not by Escape, not by "Vazgeç", not by a failed save.
 */
export function RecordFormDialog(props: RecordFormDialogProps): ReactElement {
  const { locale, form, save, onClose } = props
  const state = useRecordForm(locale, form, save, onClose)
  const { pending, focus, entered, read } = state
  const [isAsking, setIsAsking] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const sheetRef = useRef<HTMLFormElement>(null)
  const id = useId()
  const say = (key: FormMessageKey, params?: Readonly<Record<string, string>>): string =>
    formText(locale, key, params)

  // A layout effect: closing gives focus back before the page's own effects move it on.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])

  useEffect(() => {
    if (sheetRef.current !== null) moveFocus(sheetRef.current, focus ?? { at: 'start' })
  }, [focus])

  const leave = (): void => {
    if (pending) return
    if (state.isDirty) setIsAsking(true)
    else onClose()
  }

  const isSaid = canSay(form)
  const sentence = isSaid ? sayDraft(form, read, locale) : null
  const saveBy = {
    'aria-disabled': pending,
    'aria-describedby': isSaid ? partId(id, 'reads') : undefined,
  }
  return (
    <dialog
      ref={dialogRef}
      className="dialog form-dialog"
      aria-labelledby={partId(id, 'title')}
      aria-describedby={form.description === undefined ? undefined : partId(id, 'about')}
      onCancel={(event) => {
        event.preventDefault()
        leave()
      }}
      // A browser may close it anyway (Escape pressed twice): what was typed must not go with it.
      onClose={(event) => {
        if (event.currentTarget.open) return
        if (pending || state.isDirty) event.currentTarget.showModal()
        leave()
      }}
    >
      <form
        ref={sheetRef}
        className="form-sheet"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void state.send('close')
        }}
      >
        <h2 id={partId(id, 'title')}>{labelText(form.label, locale, '')}</h2>
        <div className="form-body">
          {form.description === undefined ? null : (
            <p id={partId(id, 'about')} className="form-help form-about">
              {labelText(form.description, locale, '')}
            </p>
          )}
          <FormSections locale={locale} form={form} state={state} />
        </div>
        <div className="form-foot">
          <div role="alert" tabIndex={-1} className="alert">
            {entered.failure === null ? null : saveText(entered.failure, locale)}
          </div>
          <p role="status" className={state.justSaved ? 'form-saved' : 'visually-hidden'}>
            {pending ? say('saving') : null}
            {state.justSaved ? say('saved_next') : null}
          </p>
          {isSaid ? (
            <div id={partId(id, 'reads')} className="form-reads">
              <p className="form-help">
                {say('reads', { record: labelText(form.recordLabel, locale, '') })}
              </p>
              <p className={sentence === null ? 'form-help' : 'form-sentence'}>
                {sentence ?? say('reads_waits')}
              </p>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="button-secondary form-cancel"
          aria-disabled={pending}
          onClick={leave}
        >
          {say('cancel')}
        </button>
        <button
          type="button"
          className="button-secondary form-next"
          {...saveBy}
          onClick={() => {
            void state.send('next')
          }}
        >
          {say('save_next')}
        </button>
        <button type="submit" className="button-primary form-save" {...saveBy}>
          {pending ? say('saving') : say('save')}
        </button>
      </form>
      {isAsking ? (
        <ConfirmDialog
          title={say('leave_title')}
          confirmLabel={say('leave')}
          cancelLabel={say('stay')}
          pending={false}
          onConfirm={onClose}
          onCancel={() => {
            setIsAsking(false)
          }}
        >
          <p>{say('leave_text')}</p>
        </ConfirmDialog>
      ) : null}
    </dialog>
  )
}
