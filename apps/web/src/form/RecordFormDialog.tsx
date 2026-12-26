import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { Locale } from '../messages.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { labelText } from '../ui/show.ts'
import { canSay, sayDraft } from './draft.ts'
import { FormSections } from './FormSections.tsx'
import { partId } from './ids.ts'
import { formText, type FormMessageKey } from './messages-form.ts'
import { hasMore, standingSentence } from './over-record.ts'
import { overlapText } from './overlap-text.ts'
import { reasonText, unplacedText } from './reason.ts'
import type { FormDefinition, OtherRow } from './types.ts'
import { useRecordForm, type Changing, type FocusOn, type SaveRecord } from './use-record-form.ts'
import { changeText, saveText } from './value-reader.ts'

/** Of a record whose number was typed in a table (OpenRecordDialog.tsx): what the window has in place of its own. */
export interface OpeningParts {
  readonly title: string
  /** What is known already and cannot be changed here. */
  readonly fixed: readonly { readonly label: string; readonly value: string }[]
  readonly notes: readonly string[]
  /**
   * Under the fields: what was found of the number; its place is kept until something is. `isClosed`: whether a press
   * there is taken now, by the pointer or by a key.
   */
  readonly found: (isClosed: (isByPointer: boolean) => boolean) => ReactNode
  /** Null: nothing can be opened yet, and Enter is not remembered. */
  readonly save: {
    readonly label: string
    /** False: only by a press on it. */
    readonly isByEnter: boolean
  } | null
}

/** Of a record that is there and is changed (ChangeRecordDialog.tsx). */
export interface ChangingParts extends Changing {
  readonly title: string
  readonly onReadAgain: () => void
}

export interface RecordFormDialogProps {
  readonly locale: Locale
  readonly form: FormDefinition
  /** Sends one record; the page refreshes what it shows once this says `ok`. */
  readonly save: SaveRecord
  /** Those of its kind that are there, so that it can be said which of them it meets; none while they are not read. */
  readonly others?: readonly OtherRow[]
  /** `mayBeSaved`: no `ok` came, but something may stand in the table now: the page looks again. */
  readonly onClose: (mayBeSaved: boolean) => void
  readonly opening?: OpeningParts
  /** Then `save` is not asked. */
  readonly changing?: ChangingParts
}

const BOXES = 'input, select, textarea, .form-list-button'
const NO_ROWS: readonly OtherRow[] = []
const WRONG = '[aria-invalid="true"], .form-list-wrong'

function moveFocus(sheet: HTMLElement, focus: FocusOn): void {
  const find = (selector: string): HTMLElement | null => sheet.querySelector(selector)
  switch (focus.at) {
    case 'start':
      ;(find(BOXES) ?? find('h2'))?.focus()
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

/** In an open list Enter takes what is marked there. A browser that cannot say so has the list closed. */
function isOpenList(list: HTMLSelectElement): boolean {
  try {
    return list.matches(':open')
  } catch {
    return false
  }
}

/** Whoever presses twice meant what was there before: a button that has just come takes no press yet. */
const NEW_MS = 500
const TWICE_MS = 700
function useIsNew(what: string | null): boolean {
  const [settled, setSettled] = useState<string | null>(null)
  useEffect(() => {
    if (what === null) return undefined
    const timer = window.setTimeout(() => {
      setSettled(what)
    }, NEW_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [what])
  return what !== null && settled !== what
}

/**
 * The window a record is added in, drawn from its definition alone; open for as long as it is rendered.
 * What was typed is not lost without a question: not by Escape, not by "Vazgeç", not by a failed save.
 */
export function RecordFormDialog(props: RecordFormDialogProps): ReactElement {
  const { locale, save, others = NO_ROWS, onClose, opening, changing } = props
  const state = useRecordForm({ locale, form: props.form, save, changing, onClose })
  const { form, pending, focus, entered, read, isDirty, stands } = state
  const { stage, was = null, held = null, isHeld = false } = changing?.seen ?? {}
  const isUnsettled = changing === undefined ? state.unsettled !== null : changing.seen.isUnsettled
  const isUnknown = changing === undefined ? state.unsettled === 'unknown' : isUnsettled
  /** It does not go without a question. */
  const isKept = isDirty || (changing !== undefined && isUnsettled)
  /**
   * Whether they want to leave it as it is: another number is another question, and null none. It is asked anew when the
   * browser has closed the window under it: the window that is there again would lie over the one of before.
   */
  const [asking, setAsking] = useState<number | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const sheetRef = useRef<HTMLFormElement>(null)
  const id = useId()
  const openedAt = useRef(0)
  const isNew = useIsNew(opening?.save?.label ?? null)
  const say = (key: FormMessageKey, params?: Readonly<Record<string, string>>): string =>
    formText(locale, key, params)

  // A layout effect: closing gives focus back before the page's own effects move it on.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    openedAt.current = performance.now()
    return () => {
      dialog?.close()
    }
  }, [])

  useEffect(() => {
    if (sheetRef.current !== null) moveFocus(sheetRef.current, focus ?? { at: 'start' })
  }, [focus])

  // The box they stood in may be none in this record.
  const isRead = stands !== null
  useEffect(() => {
    const { activeElement: focused } = document
    const sheet = sheetRef.current
    if (isRead && sheet !== null && !sheet.contains(focused)) moveFocus(sheet, { at: 'start' })
  }, [isRead])

  // What somebody else has changed may stand where nobody looks: on a phone little of the window is in sight.
  useEffect(() => {
    if (was === null) return
    // jsdom has no such thing
    const mark = sheetRef.current?.querySelector<HTMLElement>('.form-mark') as
      { scrollIntoView?: HTMLElement['scrollIntoView'] } | null | undefined
    mark?.scrollIntoView?.({ block: 'center' })
  }, [was])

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
    onClose(isUnsettled)
  }
  const leave = (): void => {
    if (pending) return
    if (isKept) setAsking((last) => (last ?? 0) + 1)
    else close()
  }

  const isSaid = canSay(form)
  const reason = reasonText(form, state, locale)
  const sentence = isSaid && reason === null ? sayDraft(form, read, locale) : null
  const before = stands === null || !isSaid ? null : standingSentence(form, stands, locale)
  const overlap = overlapText(form, { draft: state.draft, read, others }, locale)
  const meets = overlap === null ? null : <p className="form-help form-overlap">{overlap}</p>
  const marks = form.sections
    .flatMap(({ fields }) => fields)
    .filter((field) => state.markOf(field) !== null).length
  const said =
    changing === undefined
      ? entered.failure === null
        ? null
        : saveText(entered.failure, locale)
      : changeText({ stage, code: entered.failure, was, marks }, locale)
  const failure = said ?? unplacedText(form, state, locale)
  const isReading = stage === 'reading' || stage === 'unread'
  const saveBy = {
    'aria-disabled': changing === undefined ? pending : state.isLocked || isHeld,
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
      // A browser may close it anyway (Escape pressed twice): it is not gone before they have said so, and unseen they
      // could neither answer nor open another one.
      onClose={(event) => {
        if (event.currentTarget.open) return
        if (pending || isKept) event.currentTarget.showModal()
        leave()
      }}
    >
      <form
        ref={sheetRef}
        className="form-sheet"
        noValidate
        onKeyDown={(event) => {
          // On a closed list as in a box: browsers do not agree on that.
          const { target, currentTarget, key, repeat } = event
          const isList = target instanceof HTMLSelectElement
          if (opening === undefined || !isList || key !== 'Enter' || repeat) return
          if (isOpenList(target)) return
          event.preventDefault()
          currentTarget.requestSubmit()
        }}
        onSubmit={(event) => {
          event.preventDefault()
          if (opening !== undefined && opening.save?.isByEnter !== true) return
          // Enter twice in the list of a cell opens the window, and not a record that needs nothing more.
          const isTwice = performance.now() - openedAt.current < TWICE_MS && !isDirty
          if ((opening !== undefined || changing !== undefined) && isTwice) return
          void state.send('close')
        }}
      >
        <h2 id={partId(id, 'title')} tabIndex={opening === undefined ? undefined : -1}>
          {opening?.title ?? changing?.title ?? labelText(form.label, locale, '')}
        </h2>
        <div className="form-body">
          {form.description === undefined ? null : (
            <p id={partId(id, 'about')} className="form-help form-about">
              {labelText(form.description, locale, '')}
            </p>
          )}
          {opening?.fixed.map(({ label, value }) => (
            <p key={label} className="form-fixed">
              <span className="form-help">{label}</span> <b>{value}</b>
            </p>
          ))}
          <FormSections locale={locale} state={state} />
          {stands !== null &&
          changing?.seen.record != null &&
          hasMore(form, changing.seen.record) ? (
            <p className="form-help form-elsewhere">{say('change_more')}</p>
          ) : null}
          {opening?.notes.map((note) => (
            <p key={note} className="form-help form-note">
              {note}
            </p>
          ))}
        </div>
        <div className="form-foot">
          {opening === undefined ? null : (
            <div className="form-found">
              {opening.found((isByPointer) => pending || (isByPointer && isNew))}
            </div>
          )}
          <div role="alert" tabIndex={-1} className="alert">
            {failure}
          </div>
          <p role="status" className={state.justSaved ? 'form-saved' : 'visually-hidden'}>
            {pending ? say('saving') : null}
            {state.justSaved ? say('saved_next') : null}
            {stage === 'reading' ? say('change_reading') : null}
          </p>
          {changing === undefined ? null : (
            <p role="status" className="form-held">
              {held === null ? null : say(held === 'saving' ? 'change_saving' : 'change_unsaved')}
            </p>
          )}
          {isSaid ? (
            <div id={partId(id, 'reads')} className="form-reads">
              <p className="form-help">
                {say(reason === null ? 'reads' : 'reads_not', {
                  record: labelText(form.recordLabel, locale, ''),
                })}
              </p>
              <p className={sentence === null || isReading ? 'form-help' : 'form-sentence'}>
                {isReading ? say('change_reading') : (sentence ?? reason ?? say('reads_waits'))}
              </p>
              {before === null || before === sentence ? null : (
                <p className="form-help form-before">
                  {say(was === null ? 'change_before' : 'change_now', { sentence: before })}
                </p>
              )}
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
        {changing !== undefined ? (
          <button
            // Another one: what was meant for the one before is not taken by it.
            key={stage === 'unread' ? 'again' : 'save'}
            type={stage === 'unread' ? 'button' : 'submit'}
            className="button-primary form-save"
            {...saveBy}
            {...(stage === 'unread'
              ? { 'aria-disabled': isHeld, onClick: changing.onReadAgain }
              : {})}
          >
            {say(pending ? 'saving' : stage === 'unread' ? 'change_read_again' : 'save')}
          </button>
        ) : opening === undefined ? (
          <>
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
          </>
        ) : opening.save === null ? null : (
          <button
            type={opening.save.isByEnter ? 'submit' : 'button'}
            className={[
              opening.save.isByEnter ? 'button-primary' : 'button-secondary',
              'form-save',
            ].join(' ')}
            aria-disabled={pending || isNew}
            onClick={(event) => {
              // Enter in a box presses it too, and is no press on what has just come under the pointer.
              if (isNew && event.detail > 0) event.preventDefault()
              else if (opening.save?.isByEnter === false) void state.send('close')
            }}
          >
            {pending ? say('saving') : opening.save.label}
          </button>
        )}
      </form>
      {asking === null ? null : (
        <ConfirmDialog
          key={asking}
          title={say(isUnknown ? 'leave_unknown_title' : 'leave_title')}
          confirmLabel={say(isUnknown ? 'leave_unknown' : 'leave')}
          cancelLabel={say('stay')}
          pending={false}
          onConfirm={close}
          onCancel={() => {
            setAsking(null)
          }}
        >
          <p>{say(isUnknown ? 'leave_unknown_text' : 'leave_text')}</p>
        </ConfirmDialog>
      )}
    </dialog>
  )
}
