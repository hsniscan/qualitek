import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react'
import type { TableView } from '../../api/views-client.ts'
import type { Locale, Translate } from '../../messages.ts'
import '../../styles/grid-paste.css'
import { labelText } from '../../ui/show.ts'
import type { CellContext } from '../cell-value.ts'
import { readClipboard } from './clipboard.ts'
import { withOtherOrder } from './doubts.ts'
import { keyParts, type KeyState } from './mapping.ts'
import { keepPaste, pastesOf } from './memory.ts'
import { LIST_SIGN, sayIn } from './messages-paste.ts'
import { PasteBox } from './PasteBox.tsx'
import { PasteMapping, sheetColumns } from './PasteMapping.tsx'
import { PastePreview, type Reading } from './PastePreview.tsx'
import { PasteQuestions } from './PasteQuestions.tsx'
import { clipboardText, numberText } from './problem-text.ts'
import { askedOf, withChoice, withMarked, type Asked } from './questions.ts'
import { readBlock } from './read-block.ts'
import {
  kept,
  laidOut,
  openSheet,
  withColumn,
  withHeadingRows,
  withPartMissing,
  type Sheet,
} from './sheet.ts'
import { summaryOf } from './summary.ts'
import { targetsOf } from './targets.ts'

export interface PasteDialogProps {
  readonly t: Translate
  readonly locale: Locale
  readonly projectId: string
  /** Who pastes: what is remembered for the next part is theirs alone. */
  readonly person: string
  readonly view: TableView
  readonly onClose: () => void
}

type Step =
  | { readonly at: 'box'; readonly problem: string | null }
  | { readonly at: 'questions'; readonly sheet: Sheet; readonly pressed: number }
  | { readonly at: 'preview'; readonly sheet: Sheet; readonly reading: Reading }

const NO_QUESTIONS: Asked | null = null

const OPEN_QUESTION = '.paste-open input'
/** What to go to first, by what is wrong with the number of the records. */
const FIRST_OPEN: Readonly<Record<KeyState['kind'], string>> = {
  ready: OPEN_QUESTION,
  no_key: OPEN_QUESTION,
  missing: '.paste-mapping select[data-open]',
  not_said: '.paste-check input',
}

const LOOKS: Readonly<Record<Step['at'], string>> = {
  box: 'dialog paste-dialog',
  questions: 'dialog paste-dialog paste-questions',
  preview: 'dialog paste-dialog paste-wide',
}

const padded = (n: number): string => String(n).padStart(2, '0')
/** The day it is here, `YYYY-MM-DD`. */
function today(now = new Date()): string {
  return [String(now.getFullYear()), padded(now.getMonth() + 1), padded(now.getDate())].join('-')
}

/**
 * The window a part of a worksheet is pasted into: what is asked about it, and how it was read. It has no way to the
 * server: nothing is sent, nothing is written and nothing of it is stored (decision 0027, part 6-5a).
 */
export function PasteDialog(props: PasteDialogProps): ReactElement {
  const { t, locale, projectId, person, view, onClose } = props
  const [step, setStep] = useState<Step>({ at: 'box', problem: null })
  /** Why another part that was pasted over this one could not be read; this one stays. */
  const [refusal, setRefusal] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  const say = useMemo(() => sayIn(locale), [locale])
  const context = useMemo<CellContext>(
    () => ({ t, locale, lists: view.lists }),
    [t, locale, view.lists],
  )
  const [day] = useState(today)
  const pasteContext = useMemo(() => ({ locale, today: day }), [locale, day])
  const targets = useMemo(() => targetsOf(view), [view])
  const nameOf = useCallback(
    (path: string): string => {
      const target = targets.find((one) => one.path === path)
      const name = labelText(target?.name ?? {}, locale, path)
      return target?.rule.unit === undefined ? name : `${name} (${target.rule.unit})`
    },
    [targets, locale],
  )
  const table = `${projectId} ${view.id}`
  const before = (): Parameters<typeof openSheet>[2] => ({ table, pastes: pastesOf(person) })

  const sheet = step.at === 'box' ? null : step.sheet
  /** While it is asked about: the preview has its own answer. */
  const open = step.at === 'questions' ? step.sheet : null
  const laid = useMemo(() => (open === null ? null : laidOut(open, targets)), [open, targets])
  const asked = useMemo(() => {
    if (open === null || laid?.data.kind !== 'rows') return NO_QUESTIONS
    return askedOf(laid.data.rows, laid.columns, open.answers, pasteContext)
  }, [open, laid, pasteContext])

  // A layout effect: closing gives focus back before the page's own effects move it on.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])

  // Each step begins at its top, also with another part; the box takes the focus itself.
  const block = sheet?.block ?? null
  useEffect(() => {
    if (step.at === 'box') return
    const body = dialogRef.current?.querySelector('.paste-body')
    if (body != null) body.scrollTop = 0
    titleRef.current?.focus()
  }, [step.at, block])

  // What keeps the preview away comes into sight, and under the hands.
  const pressed = step.at === 'questions' ? step.pressed : 0
  const missing = laid?.number.kind ?? 'ready'
  useEffect(() => {
    if (pressed === 0) return
    dialogRef.current?.querySelector<HTMLElement>(FIRST_OPEN[missing])?.focus()
  }, [pressed, missing])

  const change = (next: Sheet): void => {
    setRefusal(null)
    setStep({ at: 'questions', sheet: next, pressed: 0 })
  }

  const leave = (): void => {
    // The columns that were chosen are there when it is opened again.
    if (sheet !== null) keepPaste(person, kept(sheet, table))
    onClose()
  }

  /** A part that is on the page is not lost for one that cannot be read. */
  const refuse = (why: string): void => {
    if (sheet === null) setStep({ at: 'box', problem: why })
    else setRefusal(say('kept_block', { why }))
  }

  const paste = (text: string): void => {
    const read = readClipboard(text)
    if (read.kind === 'refused') {
      refuse(clipboardText(read, locale))
      return
    }
    // One cell merged over several rows is still one cell.
    const isOne = read.kind === 'one' || (read.width === 1 && read.rows.length === 1)
    if (read.kind === 'one' || isOne) {
      refuse(say('one_cell'))
      return
    }
    if (sheet !== null) keepPaste(person, kept(sheet, table))
    change(openSheet(read, targets, before()))
  }

  // Wherever in the window somebody has pressed: with nothing under the hands it is the page that is pasted into. On
  // every step: who is told to copy again pastes again.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      event.preventDefault()
      paste(event.clipboardData?.getData('text/plain') ?? '')
    }
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('paste', onPaste)
    }
  })

  const goOn = (): void => {
    if (open === null || laid === null || asked === null || laid.data.kind !== 'rows') return
    setRefusal(null)
    const { rows } = laid.data
    const answers = withMarked(open.answers, asked)
    const now = askedOf(rows, laid.columns, answers, pasteContext)
    const next = { ...open, answers }
    if (laid.number.kind !== 'ready' || !now.isReady) {
      setStep((last) => ({
        ...{ at: 'questions', sheet: next },
        pressed: last.at === 'questions' ? last.pressed + 1 : 1,
      }))
      return
    }
    const read = readBlock(rows, now.doubts, pasteContext)
    const summary = summaryOf(read, rows, now.doubts.columns)
    keepPaste(person, kept(next, table))
    setStep({
      at: 'preview',
      sheet: next,
      reading: { asked: now, rows: read, pasted: rows, summary },
    })
  }

  const problem = ((): string | null => {
    if (refusal !== null) return refusal
    if (step.at !== 'questions' || laid === null) return null
    if (laid.data.kind === 'refused') {
      return laid.data.code === 'empty' ? say('rows_empty') : clipboardText(laid.data, locale)
    }
    if (step.pressed === 0) return null
    if (laid.number.kind === 'ready') return asked?.isReady === true ? null : say('not_answered')
    const paths = laid.number.kind === 'no_key' ? [] : laid.number.paths
    return numberText(laid.number, paths.map(nameOf).join(LIST_SIGN), locale)
  })()

  return (
    <dialog
      ref={dialogRef}
      className={LOOKS[step.at]}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        leave()
      }}
      // A browser may close it anyway (Escape pressed twice): the page must know it is gone.
      onClose={(event) => {
        if (!event.currentTarget.open) leave()
      }}
    >
      <header className="paste-head">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {say(step.at === 'preview' ? 'preview_title' : 'title')}
        </h2>
        {step.at === 'questions' && laid?.data.kind === 'rows' ? (
          <p>
            {say('copied', {
              rows: laid.data.rows.filter(({ isBlank }) => !isBlank).length,
              columns: sheetColumns(step.sheet).length,
            })}{' '}
            {say('nothing_written')}
          </p>
        ) : null}
      </header>
      {step.at === 'box' ? (
        <PasteBox
          say={say}
          problem={step.problem}
          numberNames={keyParts(targets)
            .map(({ path }) => nameOf(path))
            .join(LIST_SIGN)}
        />
      ) : null}
      {step.at === 'questions' ? (
        <div className="paste-body">
          <PasteMapping
            {...{ say, locale, targets, nameOf }}
            sheet={step.sheet}
            onHeadingRows={(rows) => {
              change(withHeadingRows(step.sheet, rows, targets, before()))
            }}
            onColumn={(at, path) => {
              change(withColumn(step.sheet, at, path, targets))
            }}
            onPartMissing={(path, isMissing) => {
              change(withPartMissing(step.sheet, path, isMissing))
            }}
          />
          {asked === null ? null : (
            <PasteQuestions
              {...{ say, locale, asked, nameOf }}
              isPressed={step.pressed > 0}
              onChoice={(question, choice) => {
                const answers = withChoice(step.sheet.answers, question, choice)
                change({ ...step.sheet, answers })
              }}
              onTurn={(path, told, order) => {
                const answers = withOtherOrder(step.sheet.answers, path, told, order)
                change({ ...step.sheet, answers })
              }}
            />
          )}
        </div>
      ) : null}
      {step.at === 'preview' ? (
        <PastePreview
          {...{ say, context, view, targets, nameOf }}
          sheet={step.sheet}
          reading={step.reading}
          onBack={() => {
            change(step.sheet)
          }}
        />
      ) : null}
      <footer className="paste-foot">
        <div role="alert" className="alert paste-alert">
          {problem}
        </div>
        {step.at === 'preview' ? (
          <>
            <button
              type="button"
              className="button-secondary"
              onClick={() => {
                change(step.sheet)
              }}
            >
              {say('back')}
            </button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => {
                setRefusal(null)
                setStep({ at: 'box', problem: null })
              }}
            >
              {say('another')}
            </button>
            <button type="button" className="button-primary" onClick={leave}>
              {say('close')}
            </button>
          </>
        ) : (
          <button type="button" className="button-secondary" onClick={leave}>
            {say('cancel')}
          </button>
        )}
        {step.at === 'questions' ? (
          <button type="button" className="button-primary" onClick={goOn}>
            {say('show_preview')}
          </button>
        ) : null}
      </footer>
    </dialog>
  )
}
