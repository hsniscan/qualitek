import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from 'react'
import type { Locale } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { labelText } from '../ui/show.ts'
import { canSay, sayDraft } from './draft.ts'
import { FormSections } from './FormSections.tsx'
import { partId } from './ids.ts'
import { formText, type FormMessageKey } from './messages-form.ts'
import { overlapText } from './overlap-text.ts'
import { reasonText, unplacedText } from './reason.ts'
import type { FormDefinition, OtherRow } from './types.ts'
import { useRecordForm, type FocusOn, type SaveRecord } from './use-record-form.ts'
import { saveText } from './value-reader.ts'

export interface RecordFormDialogProps {
  readonly locale: Locale
  readonly form: FormDefinition
  /** Sends one record; the page refreshes what it shows once this says `ok`. */
  readonly save: SaveRecord
  /** Those of its kind that are there, so that it can be said which of them it meets; none while they are not read. */
  readonly others?: readonly OtherRow[]
  /** `mayBeSaved`: no `ok` came, but something may stand in the table now: the page looks again. */
  readonly onClose: (mayBeSaved: boolean) => void
}

const BOXES = 'input, select, textarea, .form-list-button'
const NO_ROWS: readonly OtherRow[] = []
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

/** A key held down presses what the focus moves to as well: an option, the question, the next record. */
function ignoreHeldEnter(event: KeyboardEvent): void {
  if (event.key !== 'Enter' || !event.repeat) return
  if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault()
}

/**
 * The window a record is added in, drawn from its definition alone; open for as long as it is rendered.
 * What was typed is not lost without a question: not by Escape, not by "Vazgeç", not by a failed save.
 */
export function RecordFormDialog(props: RecordFormDialogProps): ReactElement {
  const { locale, form, save, others = NO_ROWS, onClose } = props
  const state = useRecordForm(locale, form, save, onClose)
  const { pending, focus, entered, read, isDirty } = state
  const isUnknown = state.unsettled === 'unknown'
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

  // Closing the tab or loading another page: the browser asks, in its own words.
  useEffect(() => {
    if (!isDirty) return undefined
    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [isDirty])

  const close = (): void => {
    onClose(state.unsettled !== null)
  }
  const leave = (): void => {
    if (pending) return
    if (isDirty) setIsAsking(true)
    else close()
  }

  const isSaid = canSay(form)
  const reason = reasonText(form, state, locale)
  const sentence = isSaid && reason === null ? sayDraft(form, read, locale) : null
  const overlap = overlapText(form, { draft: entered.draft, read, others }, locale)
  const meets = overlap === null ? null : <p className="form-help form-overlap">{overlap}</p>
  const failure =
    entered.failure === null ? unplacedText(form, state, locale) : saveText(entered.failure, locale)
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
      onKeyDownCapture={ignoreHeldEnter}
      onCancel={(event) => {
        // that of the question comes by here too
        if (event.target !== event.currentTarget) return
        event.preventDefault()
        leave()
      }}
      // A browser may close it anyway (Escape pressed twice): what was typed must not go with it.
      onClose={(event) => {
        if (event.currentTarget.open) return
        if (pending || isDirty) event.currentTarget.showModal()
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
            {failure}
          </div>
          <p role="status" className={state.justSaved ? 'form-saved' : 'visually-hidden'}>
            {pending ? say('saving') : null}
            {state.justSaved ? say('saved_next') : null}
          </p>
          {isSaid ? (
            <div id={partId(id, 'reads')} className="form-reads">
              <p className="form-help">
                {say(reason === null ? 'reads' : 'reads_not', {
                  record: labelText(form.recordLabel, locale, ''),
                })}
              </p>
              <p className={sentence === null ? 'form-help' : 'form-sentence'}>
                {sentence ?? reason ?? say('reads_waits')}
              </p>
              {meets}
            </div>
          ) : (
            meets
          )}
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
          title={say(isUnknown ? 'leave_unknown_title' : 'leave_title')}
          confirmLabel={say(isUnknown ? 'leave_unknown' : 'leave')}
          cancelLabel={say('stay')}
          pending={false}
          onConfirm={close}
          onCancel={() => {
            setIsAsking(false)
          }}
        >
          <p>{say(isUnknown ? 'leave_unknown_text' : 'leave_text')}</p>
        </ConfirmDialog>
      ) : null}
    </dialog>
  )
}
