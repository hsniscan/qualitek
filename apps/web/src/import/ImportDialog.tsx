import { IMPORT_LIMITS } from '@qualitek/engine/records'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react'
import type { ImportRunView } from '../api/imports-schema.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { Locale, MessageKey, Translate } from '../messages.ts'
import '../styles/grid-paste.css'
import '../styles/import.css'
import { labelText } from '../ui/show.ts'
import { ColumnsStep, hasNews } from './ColumnsStep.tsx'
import { ComparedStep, CountChips, LeftList, type AskNames } from './ComparedStep.tsx'
import { OpenStep, type AskCompanies } from './OpenStep.tsx'
import { FixStep, isMoving } from './fix/FixStep.tsx'
import { KnownMapping } from './KnownMapping.tsx'
import { ProblemsDownload } from './problems/ProblemsDownload.tsx'
import { FilledChecks } from './FilledChecks.tsx'
import { ProgressLine } from './ProgressLine.tsx'
import { RedList } from './RedList.tsx'
import { Conflicts, RefusedList } from './RefusedRows.tsx'
import { newSpellings } from './spelling-work.ts'
import { createImportSession, type ImportState, type Phase } from './session.ts'
import type { QuestionsView, WorkSetup } from './sheet-work.ts'
import { importTargets } from './targets.ts'
import { countText, reasonText } from './words.ts'
import type { RemoteWork } from './work-port.ts'

export interface ImportDialogProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: Pick<RecordsClient, 'imports' | 'options' | 'recordCount' | 'resolve'>
  readonly projectId: string
  readonly person: string
  /** As the table was when the window was opened: it stays so. */
  readonly setup: WorkSetup
  /** What the table is called. */
  readonly title: string
  /** An upload that was left half done. */
  readonly resume?: ImportRunView | undefined
  /** `hasWritten`: records are there that the table on screen may not have. */
  readonly onClose: (hasWritten: boolean) => void
  /** After `onClose`: shows what is red in the table. Undefined: there is no table under the window. */
  readonly onTexts?: (() => void) | undefined
  readonly connect?: (() => RemoteWork) | undefined
}

type Screen = 'choose' | 'sheets' | 'columns' | 'fixes' | 'busy' | 'opens' | 'compared' | 'end'
const SCREENS: Readonly<Record<Phase, Screen>> = {
  choose: 'choose',
  refused: 'choose',
  reading: 'busy',
  sheets: 'sheets',
  mapping: 'columns',
  questions: 'columns',
  fixes: 'fixes',
  comparing: 'busy',
  opens: 'opens',
  compared: 'compared',
  writing: 'busy',
  interrupted: 'end',
  stopped: 'end',
  left: 'end',
  done: 'end',
  undoing: 'busy',
  undone: 'end',
}
const TITLES: Readonly<Record<Phase, MessageKey>> = {
  choose: 'import_open',
  refused: 'import_open',
  reading: 'import_open',
  sheets: 'import_sheets_title',
  mapping: 'import_mapping_title',
  questions: 'import_mapping_title',
  fixes: 'import_fixes_title',
  comparing: 'import_compared_title',
  opens: 'import_opens_title',
  compared: 'import_compared_title',
  writing: 'import_writing_title',
  interrupted: 'import_interrupted_title',
  stopped: 'import_stopped_title',
  left: 'import_left_title',
  done: 'import_done_title',
  undoing: 'import_undoing_title',
  undone: 'import_undone_title',
}
const LOOKS: Readonly<Record<Screen, string>> = {
  choose: 'dialog paste-dialog import-dialog',
  sheets: 'dialog paste-dialog import-dialog',
  busy: 'dialog paste-dialog import-dialog',
  end: 'dialog paste-dialog import-dialog',
  columns: 'dialog paste-dialog paste-questions import-dialog',
  fixes: 'dialog paste-dialog paste-wide import-dialog',
  opens: 'dialog paste-dialog paste-questions import-dialog',
  compared: 'dialog paste-dialog paste-wide import-dialog',
}
const UNDER_WAY: ReadonlySet<Phase> = new Set(['writing', 'undoing'])

const nameAsker =
  (records: ImportDialogProps['records'], projectId: string, type: string): AskNames =>
  async (field, ids) => {
    const written = await records.options(projectId, type, { field, for: 'write', ids })
    // Whose a record is they may see without writing it.
    const answer = written.ok ? written : await records.options(projectId, type, { field, ids })
    const options = answer.ok ? answer.data.options : []
    return new Map(options.map((option) => [option.id, option.label]))
  }

const companyAsker =
  (records: ImportDialogProps['records'], projectId: string): AskCompanies =>
  async (type, field) => {
    const answer = await records.options(projectId, type, { field, for: 'write', search: '' })
    return new Map((answer.ok ? answer.data.options : []).map(({ id, label }) => [id, label]))
  }

const ownerAsker =
  (records: ImportDialogProps['records'], projectId: string, type: string, field: string) =>
  async (): ReturnType<AskCompanies> => {
    const answer = await records.options(projectId, type, { field, for: 'write', search: '' })
    return new Map((answer.ok ? answer.data.options : []).map(({ id, label }) => [id, label]))
  }

/** "Excel yükle": one upload, from the choosing of the file to its undoing (decision 0034 §1). */
export function ImportDialog(props: ImportDialogProps): ReactElement {
  const { t, locale, records, projectId, person, title, resume, onClose, connect } = props
  const [setup] = useState(props.setup)
  const [session] = useState(() =>
    createImportSession({
      ...{ client: records.imports, resolve: records.resolve, projectId, person, setup, resume },
      options: records.options,
      ...(connect === undefined ? {} : { connect }),
    }),
  )
  const [askNames] = useState(() => nameAsker(records, projectId, setup.table.recordType))
  const [askCompanies] = useState(() => companyAsker(records, projectId))
  const state = useSyncExternalStore(session.subscribe, session.state)
  const { phase, reason, mapping, compared, run, progress } = state
  const screen = SCREENS[phase]
  const targets = useMemo(() => importTargets(setup.table, setup.entry), [setup])
  const [askOwners] = useState(() =>
    ownerAsker(
      ...([records, projectId, setup.table.recordType] as const),
      targets.find(({ isOwner }) => isOwner)?.spot?.field ?? '',
    ),
  )
  // Every column of the file offers every one of them.
  const names = useMemo(
    () => new Map(targets.map(({ path, name }) => [path, labelText(name, locale, path)])),
    [targets, locale],
  )
  const nameOf = (path: string): string => names.get(path) ?? path
  const n = (count: number): string => countText(count, locale)

  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const titleId = useId()
  /** What was open when somebody wanted to go on; forgotten with the next answer. */
  const [pressedOn, setPressedOn] = useState<object | null>(null)
  const [isOpensPressed, setIsOpensPressed] = useState(false)
  if (isOpensPressed && (phase !== 'opens' || state.opens?.isReady === true))
    setIsOpensPressed(false)
  const isPressed = pressedOn !== null && pressedOn === (state.questions ?? mapping)
  /** The whole mapping of a file that is known, and not only what is new in it. */
  const [isEditing, setIsEditing] = useState(false)
  const isKnown = mapping?.known != null
  const isBrief = isKnown && !isEditing && hasNews(state)
  const isChoosing = mapping?.known?.kind === 'several'
  const [isStopping, setIsStopping] = useState(false)
  const [isUndoAsked, setIsUndoAsked] = useState(false)
  if (isStopping && phase !== 'writing') setIsStopping(false)
  if (isUndoAsked && screen !== 'end') setIsUndoAsked(false)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])
  useEffect(
    () => () => {
      session.close()
    },
    [session],
  )
  const [opensPage, setOpensPage] = useState(0)
  const heading = isUndoAsked ? 'import_undo_title' : TITLES[phase]
  useEffect(() => {
    const body = dialogRef.current?.querySelector('.paste-body')
    if (body != null) body.scrollTop = 0
    titleRef.current?.focus()
  }, [heading, opensPage])
  const [answered, setAnswered] = useState(0)
  const onAnswered = (): void => {
    if (session.state().phase === 'compared') setAnswered((count) => count + 1)
  }
  // What was answered is off the screen while the rows are asked about once more: the next question, or the heading.
  useEffect(() => {
    if (answered === 0) return
    const next = dialogRef.current?.querySelector<HTMLElement>(
      '.import-asked.is-open :is(select, input)',
    )
    ;(next ?? titleRef.current)?.focus()
  }, [answered])
  const asked = state.questions
  const hasQuestions = asked !== null && (asked.questions.length > 0 || hasSpellingNews(asked))
  useEffect(() => {
    if (!hasQuestions) return
    dialogRef.current
      ?.querySelector<HTMLElement>('.import-questions :is(input, select, [tabindex])')
      ?.focus()
  }, [hasQuestions, phase])
  const isUnderWay = UNDER_WAY.has(phase)
  const { isOpening } = state
  const asksToLeave = isUnderWay || isOpening || state.isCompanyLeft
  useEffect(() => {
    if (!asksToLeave) return undefined
    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [asksToLeave])
  // The button that was pressed is closed.
  useEffect(() => {
    if (isOpening) titleRef.current?.focus()
  }, [isOpening])

  const close = (): void => {
    onClose((run?.lastPart ?? 0) > 0)
  }
  const goOn = async (): Promise<void> => {
    const stay = (): void => {
      const { questions, mapping: open } = session.state()
      setPressedOn(questions ?? open)
    }
    if (session.state().phase === 'mapping') {
      if (session.state().mapping?.isReady !== true) {
        stay()
        return
      }
      await session.toQuestions()
      if (session.state().phase !== 'questions') return
      // They are drawn under the columns, and answered first; not those of an earlier upload.
      const { questions } = session.state()
      const isKnownAll = questions?.before.every((one) => one.isKnown) === true
      if (!isKnownAll || hasSpellingNews(questions)) return
    }
    await session.acceptMarked()
    if (session.state().questions?.isReady === true) await session.compare()
    else stay()
  }

  const openAndGoOn = async (): Promise<void> => {
    const { isOpen } = await session.continueOpens()
    if (session.state().phase !== 'opens') return
    if (isOpen) setIsOpensPressed(true)
    // More of the file turned out not to be there: it is another page under the same heading.
    else if (session.state().reason === null) setOpensPage((page) => page + 1)
  }
  useEffect(() => {
    if (isOpensPressed)
      dialogRef.current?.querySelector<HTMLElement>('.paste-body [aria-invalid="true"]')?.focus()
  }, [isOpensPressed])

  const hasLists =
    phase === 'done' &&
    compared !== null &&
    compared.left +
      compared.red +
      compared.groups.refused.count +
      (state.written?.refused.length ?? 0) >
      0
  const said = reasonText(reason, { t, locale })
  const open = isOpensPressed
    ? t('import_not_answered')
    : isPressed
      ? openText(state, nameOf, t)
      : null
  const list = {
    ...{ t, locale, session, state, targets, nameOf, askNames, table: setup.table },
    standIn: setup.entry.standIn ?? {},
    isFromBefore: setup.entry.isFromBefore === true,
    isNumbered: setup.entry.isNumbered,
  }
  const secondary = (label: MessageKey, onClick: () => void, isClosed = false): ReactElement => (
    <button type="button" className="button-secondary" disabled={isClosed} onClick={onClick}>
      {t(label)}
    </button>
  )
  const primary = (text: string, onClick: () => void, isClosed = false): ReactElement => (
    <button type="button" className="button-primary" disabled={isClosed} onClick={onClick}>
      {text}
    </button>
  )
  const askUndo = (): void => {
    void session.askUndo().then(() => {
      if (session.state().undo !== null) setIsUndoAsked(true)
    })
  }

  const edit = (): void => {
    setIsEditing(true)
    // The button is gone.
    titleRef.current?.focus()
    if (phase === 'compared') void session.toQuestions()
  }

  const foot = ((): ReactNode => {
    if (isUndoAsked)
      return (
        <>
          {secondary('import_cancel', () => {
            setIsUndoAsked(false)
          })}
          {primary(t('import_undo'), () => {
            void session.undo()
          })}
        </>
      )
    switch (phase) {
      case 'mapping':
      case 'questions':
        return (
          <>
            {secondary('import_cancel', close)}
            {primary(t('import_compare'), () => {
              void goOn()
            })}
          </>
        )
      case 'fixes': {
        const count = state.fixes?.proposals.filter(isMoving).length ?? 0
        return (
          <>
            {secondary('import_back', () => {
              void session.backToColumns()
            })}
            {primary(
              count === 0 ? t('import_fix_go_none') : t('import_fix_go', { n: n(count) }),
              () => {
                void session.continueFixes()
              },
            )}
          </>
        )
      }
      case 'opens':
        return (
          <>
            {secondary(
              'import_back',
              () => {
                void (state.fixes === null ? session.toQuestions() : session.backToFixes())
              },
              isOpening,
            )}
            {primary(
              t('import_opens_go'),
              () => {
                void openAndGoOn()
              },
              isOpening,
            )}
          </>
        )
      case 'compared': {
        const count = compared?.toWrite ?? 0
        const isLast = count === 0 && run !== null
        return (
          <>
            {secondary('import_back', () => {
              if (state.opens !== null) void session.backToOpens()
              else void (state.fixes === null ? session.toQuestions() : session.backToFixes())
            })}
            {primary(
              isLast ? t('import_finish') : t('import_write', { n: n(count) }),
              () => {
                void session.write()
              },
              (count === 0 && !isLast) || compared?.sharing?.isAgreed === false,
            )}
          </>
        )
      }
      case 'reading':
      case 'comparing':
        return secondary('import_cancel', () => {
          session.cancel()
        })
      case 'writing':
        return isStopping
          ? null
          : secondary('import_stop_here', () => {
              setIsStopping(true)
              session.cancel()
            })
      case 'undoing':
        return null
      case 'interrupted':
        return (
          <>
            {secondary('import_leave', () => {
              void session.leave()
            })}
            {secondary('import_undo', askUndo)}
            {primary(t('import_resume'), () => {
              void session.resume()
            })}
          </>
        )
      case 'stopped':
      case 'left':
      case 'done':
        return (
          <>
            {(run?.lastPart ?? 0) > 0 ? secondary('import_undo', askUndo) : null}
            {props.onTexts === undefined || phase !== 'done' || (run?.texts ?? 0) === 0
              ? null
              : secondary('import_to_texts', () => {
                  close()
                  props.onTexts?.()
                })}
            {primary(t('import_to_table'), close)}
          </>
        )
      case 'undone':
        return primary(t('import_to_table'), close)
      default:
        return secondary('import_cancel', close)
    }
  })()

  return (
    <dialog
      ref={dialogRef}
      className={LOOKS[hasLists ? 'columns' : screen]}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        // A way out of the question, and of a comparison; never of a writing.
        if (isUndoAsked) setIsUndoAsked(false)
        else if (phase === 'comparing' || phase === 'reading') session.cancel()
        else if (!isUnderWay) close()
      }}
      onClose={({ currentTarget: dialog }) => {
        if (dialog.open) return
        // The browser closes it all the same when Escape is pressed twice.
        if (isUnderWay) dialog.showModal()
        else close()
      }}
      // A file that misses the box would take the place of the page.
      onDragOver={(event) => {
        event.preventDefault()
      }}
      onDrop={(event) => {
        event.preventDefault()
      }}
    >
      <header className="paste-head">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          {t(heading)}
        </h2>
        <p>
          <Facts {...{ t, state, title, n }} />
        </p>
      </header>
      <div className="paste-body">
        {screen === 'choose' ? (
          <ChooseStep
            {...{ t, n, resume }}
            opens={setup.entry.mode !== 'update'}
            onFile={(file) => {
              void session.chooseFile(file)
            }}
          />
        ) : null}
        {phase === 'sheets' ? (
          <ul className="import-sheets">
            {state.sheets.map(({ name, hidden }, at) =>
              hidden ? null : (
                <li key={at}>
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={() => {
                      void session.chooseSheet(at)
                    }}
                  >
                    {name}
                  </button>
                </li>
              ),
            )}
          </ul>
        ) : null}
        {screen === 'columns' || phase === 'compared' ? (
          <KnownMapping
            {...{ t, locale, state }}
            onChoose={(id) => {
              // The buttons go with the answer.
              titleRef.current?.focus()
              void session.useMapping(id)
            }}
            onEdit={isBrief || phase === 'compared' ? edit : undefined}
          />
        ) : null}
        {screen === 'columns' && mapping !== null && !isChoosing ? (
          <ColumnsStep {...{ ...list, mapping, isPressed, isBrief, askOwners }} />
        ) : null}
        {(phase === 'opens' || phase === 'compared') && mapping !== null
          ? mapping.standIns.map(({ holder, by }) => (
              <p key={holder}>
                {t('import_stand_in', { name: nameOf(holder), other: nameOf(by) })}
              </p>
            ))
          : null}
        {screen === 'busy' ? (
          <>
            <ProgressLine
              // Another count: it is said at once.
              key={phase}
              text={busyText(phase, progress, t, n)}
              done={progress?.done ?? 0}
              total={progress?.total ?? null}
            />
            {isStopping ? <p>{t('import_stopping')}</p> : null}
          </>
        ) : null}
        {phase === 'fixes' && state.fixes !== null ? (
          <FixStep
            {...{ t, locale, session, nameOf, fixes: state.fixes }}
            onEdit={() => {
              setIsEditing(true)
              void session.backToColumns()
            }}
          />
        ) : null}
        {phase === 'opens' && state.opens !== null ? (
          <>
            {isOpening ? (
              <ProgressLine text={t('import_company_opening')} done={0} total={null} />
            ) : null}
            <fieldset className="import-closing" disabled={isOpening}>
              <OpenStep
                {...{ t, locale, session, nameOf, askCompanies, opens: state.opens }}
                companyName={labelText(
                  targets.find(({ rule, isOwner }) => rule.type === 'party' && isOwner)?.ownName ??
                    targets.find(({ rule }) => rule.type === 'party')?.ownName ??
                    {},
                  locale,
                  '',
                )}
                linkName={(path) => {
                  const link = setup.entry.open?.links.find((one) => one.path === path)
                  return link === undefined
                    ? nameOf(`${path}[0]`)
                    : labelText(link.label, locale, path)
                }}
                isPressed={isOpensPressed}
              />
            </fieldset>
          </>
        ) : null}
        {phase === 'compared' && compared !== null ? (
          <ComparedStep {...{ ...list, compared, onAnswered }} />
        ) : null}
        {screen === 'end' ? (
          isUndoAsked ? (
            <>
              <p>{t('import_undo_all')}</p>
              {(state.undo?.changedSince ?? 0) === 0 ? null : (
                <p>{t('import_undo_changed', { n: n(state.undo?.changedSince ?? 0) })}</p>
              )}
            </>
          ) : (
            <>
              <End {...{ t, locale, n, state }} />
              {phase === 'done' ? (
                <FilledChecks {...{ t, locale, records, projectId, setup }} />
              ) : null}
              {(phase === 'done' || phase === 'stopped') && compared !== null ? (
                <>
                  <ProblemsDownload {...{ ...list, compared }} />
                  <Conflicts {...{ ...list, compared }} />
                  <RefusedList {...{ ...list, compared }} />
                  <RedList {...{ ...list, compared }} />
                  <LeftList {...{ ...list, compared }} />
                </>
              ) : null}
            </>
          )
        ) : null}
      </div>
      <footer className="paste-foot">
        <div role="alert" className="alert paste-alert">
          {open ?? said}
        </div>
        {foot}
      </footer>
    </dialog>
  )
}

type Count = (count: number) => string

/** What is not said yet, when somebody wants to go on. */
const hasSpellingNews = ({ spellings }: QuestionsView): boolean =>
  newSpellings(spellings).length + spellings.misfits.length > 0

function openText(state: ImportState, nameOf: (path: string) => string, t: Translate): string {
  const { mapping, questions } = state
  if (questions !== null) return t('import_not_answered')
  if (mapping?.known?.kind === 'several') return t('import_known_choose')
  if (mapping === null || mapping.key.kind === 'ready') {
    const isTwice = mapping?.columns.some((one) => one.isTwice && !one.isSaid) === true
    const isAgain = mapping?.columns.some((one) => one.isAgain && !one.isSaid) === true
    if (isTwice) return t('import_twice_open')
    if (mapping?.owner?.kind === 'all' && mapping.owner.chosen === null)
      return t('import_owner_open')
    return t(isAgain ? 'import_again_open' : 'import_elsewhere_open')
  }
  if (mapping.key.kind === 'no_key') return t('import_number_missing', { names: '' })
  const names = mapping.key.paths.map(nameOf).join('; ')
  return t(mapping.key.kind === 'missing' ? 'import_number_missing' : 'import_number_not_said', {
    names,
  })
}

function Facts({
  t,
  state,
  title,
  n,
}: {
  readonly t: Translate
  readonly state: ImportState
  readonly title: string
  readonly n: Count
}): ReactElement {
  const { phase, fileName, mapping, run, sheets, sheet } = state
  const file = fileName ?? run?.fileName ?? null
  if (file === null || phase === 'choose' || phase === 'refused')
    return (
      <>
        {title}. {t('import_nothing_written')}
      </>
    )
  const rows = n(mapping?.dataRows ?? 0)
  if (phase === 'mapping' || phase === 'questions') {
    const columns = n(mapping?.columns.filter(({ samples }) => samples.length > 0).length ?? 0)
    const name = sheet === null ? '' : (sheets[sheet]?.name ?? '')
    const hidden = mapping?.hiddenRows ?? 0
    return (
      <>
        {t('import_file_facts', { file, sheet: name, rows, columns })}
        {hidden === 0 ? null : ` ${t('import_hidden_rows', { n: n(hidden) })}`}
      </>
    )
  }
  if (phase === 'fixes') return <>{t('import_fixes_facts')}</>
  if (phase === 'opens') return <>{t('import_opens_facts')}</>
  if (phase === 'compared')
    return <>{t(run === null ? 'import_compared_facts' : 'import_goes_on_facts', { file, rows })}</>
  return <>{file}</>
}

function busyText(phase: Phase, progress: ImportState['progress'], t: Translate, n: Count): string {
  const done = n(progress?.done ?? 0)
  const total = progress?.total ?? null
  if (phase === 'reading') return t('import_reading', { n: done })
  if (phase === 'writing' && total === null) return t('import_opening')
  const key =
    phase === 'comparing'
      ? 'import_comparing'
      : phase === 'writing'
        ? 'import_writing'
        : 'import_undoing'
  return t(key, { n: done, m: n(total ?? 0) })
}

function ChooseStep({
  t,
  n,
  resume,
  opens,
  onFile,
}: {
  readonly t: Translate
  readonly n: Count
  readonly resume: ImportRunView | undefined
  readonly opens: boolean
  readonly onFile: (file: File) => void
}): ReactElement {
  const input = useRef<HTMLInputElement>(null)
  const [isOver, setIsOver] = useState(false)
  return (
    <>
      {resume === undefined ? null : <p>{t('import_interrupted_file', reached(resume, n))}</p>}
      <div
        className={isOver ? 'import-drop is-over' : 'import-drop'}
        onDragEnter={() => {
          setIsOver(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsOver(false)
        }}
        onDrop={(event) => {
          event.preventDefault()
          setIsOver(false)
          const [file] = event.dataTransfer.files
          if (file !== undefined) onFile(file)
        }}
      >
        <strong>{t('import_drop')}</strong>
        <span>{t('import_drop_limit', { most: n(IMPORT_LIMITS.fileRows) })}</span>
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            input.current?.click()
          }}
        >
          {t('import_choose_file')}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".xlsx"
          aria-label={t('import_choose_file')}
          onChange={(event) => {
            const file = event.target.files?.[0]
            // The same file can be chosen again.
            event.target.value = ''
            if (file !== undefined) onFile(file)
          }}
        />
      </div>
      <ul className="import-does">
        <li>{t(opens ? 'import_does_open' : 'import_does_not_open')}</li>
        <li>{t('import_does_skip')}</li>
        <li>{t('import_does_change')}</li>
      </ul>
      <p className="paste-help">{t('import_can_undo')}</p>
    </>
  )
}

const reached = (
  { opened, changed, planned }: ImportRunView,
  n: Count,
): { readonly n: string; readonly m: string } => ({
  n: n((opened ?? 0) + (changed ?? 0)),
  m: n(planned ?? 0),
})

/** What came of it. */
function End({
  t,
  locale,
  n,
  state,
}: {
  readonly t: Translate
  readonly locale: Locale
  readonly n: Count
  readonly state: ImportState
}): ReactElement {
  const { phase, run, undo, compared, written, mapping } = state
  if (phase === 'undone') {
    const kept = undo?.skipped.length ?? 0
    return (
      <>
        <p>{t('import_undone')}</p>
        {kept === 0 ? null : <p>{t('import_undone_kept', { n: n(kept) })}</p>}
        {(undo?.partiesLeft ?? 0) === 0 ? null : (
          <p>{t('import_undone_companies', { n: n(undo?.partiesLeft ?? 0) })}</p>
        )}
      </>
    )
  }
  if (phase === 'interrupted')
    return (
      <>
        <p>{t('import_interrupted', run === null ? { n: 0, m: 0 } : reached(run, n))}</p>
        <p className="paste-help">{t('import_leave_help')}</p>
      </>
    )
  const [opened, changed] = [run?.opened ?? 0, run?.changed ?? 0]
  if (phase === 'done' && compared !== null) {
    const { groups } = compared
    // What was opened for the rows is no row itself.
    const besides = written?.besides ?? { opened: 0, refused: 0 }
    // Without the answer to the last part only their number is known.
    const refused =
      groups.refused.count + (written?.refused.length ?? run?.refused ?? 0) - besides.refused
    const unticked = (['new', 'similar', 'binned'] as const).reduce(
      (sum, group) => sum + groups[group].count - groups[group].ticked,
      0,
    )
    const rest = opened + changed + refused + unticked + groups.repeated.count
    return (
      <>
        <CountChips
          locale={locale}
          chips={[
            { n: opened, text: t('import_n_opened') },
            { n: changed, text: t('import_n_changed') },
            {
              n: Math.max(0, (mapping?.dataRows ?? 0) + besides.opened - rest),
              text: t('import_n_kept'),
            },
            ...(unticked === 0 ? [] : [{ n: unticked, text: t('import_n_unticked') }]),
            { n: refused, text: t('import_n_not_written'), isWrong: true },
            ...(besides.refused === 0
              ? []
              : [{ n: besides.refused, text: t('import_n_not_opened'), isWrong: true }]),
          ]}
        />
        {(run?.texts ?? 0) === 0 ? null : <p>{t('import_red_after', { n: n(run?.texts ?? 0) })}</p>}
        <p>{t('import_undo_help')}</p>
      </>
    )
  }
  return (
    <>
      <p>{phase === 'left' ? t('import_left_so') : null}</p>
      {run === null ? null : <p>{t('import_stopped', reached(run, n))}</p>}
    </>
  )
}
