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
import { ComparedStep, LeftList, type AskNames } from './ComparedStep.tsx'
import { OpenStep, type AskCompanies } from './OpenStep.tsx'
import { FixStep, isMoving } from './fix/FixStep.tsx'
import { KnownMapping } from './KnownMapping.tsx'
import { ProblemsDownload } from './problems/ProblemsDownload.tsx'
import { FilledChecks } from './FilledChecks.tsx'
import { ProgressLine } from './ProgressLine.tsx'
import { RedList } from './RedList.tsx'
import { UndoTold } from './AskedText.tsx'
import { End, reached } from './End.tsx'
import { Conflicts, RefusedList } from './RefusedRows.tsx'
import { newSpellings } from './spelling-work.ts'
import { createImportSession, type ImportState, type Phase } from './session.ts'
import type { QuestionsView, WorkSetup } from './sheet-work.ts'
import { importTargets } from './targets.ts'
import { secondList, secondSide, ThenNotes, WaitingList } from './ThenPart.tsx'
import { askedSoFar, countText, reasonText, writeText } from './words.ts'
import type { RemoteWork } from './work-port.ts'

export interface ImportDialogProps {
  readonly t: Translate
  readonly locale: Locale
  readonly records: Pick<
    RecordsClient,
    'exportOpen' | 'imports' | 'options' | 'recordCount' | 'resolve'
  >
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
  /** To what the person and their colleagues have asked for; left out: the table is not at hand. */
  readonly onProposals?: (() => void) | undefined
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
      ...{ options: records.options, openMarks: records.exportOpen },
      ...(connect === undefined ? {} : { connect }),
    }),
  )
  const [askNames] = useState(() => nameAsker(records, projectId, setup.table.recordType))
  const [side] = useState(() => secondSide(setup, locale))
  const [askSecondNames] = useState(() => nameAsker(records, projectId, setup.then?.type ?? ''))
  const [askCompanies] = useState(() => companyAsker(records, projectId))
  const state = useSyncExternalStore(session.subscribe, session.state)
  const { phase, reason, mapping, compared, run, progress, then } = state
  const runs = [run, then?.run ?? null].flatMap((one) => (one === null ? [] : [one]))
  const hasParts = runs.some(({ lastPart }) => (lastPart ?? 0) > 0)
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
  const [pressedOn, setPressedOn] = useState<readonly unknown[] | null>(null)
  const [isOpensPressed, setIsOpensPressed] = useState(false)
  if (isOpensPressed && (phase !== 'opens' || state.opens?.isReady === true))
    setIsOpensPressed(false)
  const isPressed = pressedOn?.every((one, at) => one === saidIn(state)[at]) === true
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
  const hasQuestions = [state.questions, then?.questions ?? null].some(
    (asked) => asked !== null && (asked.questions.length > 0 || hasSpellingNews(asked)),
  )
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
    onClose(hasParts)
  }
  const goOn = async (): Promise<void> => {
    const stay = (): void => {
      setPressedOn(saidIn(session.state()))
    }
    if (session.state().phase === 'mapping') {
      const { mapping: open, then: second } = session.state()
      if (open?.isReady !== true || second?.mapping?.status === 'open') {
        stay()
        return
      }
      await session.toQuestions()
      if (session.state().phase !== 'questions') return
      // They are drawn under the columns, and answered first; not those of an earlier upload.
      const { questions, then: ofSecond } = session.state()
      const all = [questions, ofSecond?.questions ?? null].filter((one) => one !== null)
      const isKnownAll = all.every(({ before }) => before.every((one) => one.isKnown))
      if (!isKnownAll || all.some(hasSpellingNews)) return
    }
    await session.acceptMarked()
    const { questions, then: ofSecond } = session.state()
    if (questions?.isReady === true && ofSecond?.questions?.isReady !== false)
      await session.compare()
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
    [state, then].some(
      (one) =>
        one !== null &&
        one.compared !== null &&
        one.compared.left +
          one.compared.stands +
          one.compared.red +
          one.compared.groups.refused.count +
          (one.compared.waiting ?? 0) +
          (one.written?.refused.length ?? 0) >
          0,
    )
  const asked = askedSoFar(state, then).proposed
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
  const isListed = (phase === 'done' || phase === 'stopped') && compared !== null
  const second = compared === null ? null : secondList({ ...list, compared }, side, askSecondNames)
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
      const { undo: asked, phase: at } = session.state()
      if (asked !== null && at !== 'undone') setIsUndoAsked(true)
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
        const ofSecond = then?.compared?.toWrite ?? 0
        const count = (compared?.toWrite ?? 0) + ofSecond
        const toSend = (compared?.toSend ?? 0) + (then?.compared?.toSend ?? 0)
        const isLast = toSend === 0 && runs.length > 0
        return (
          <>
            {side === null || ofSecond === 0 ? null : (
              <p className="paste-help import-both">
                {t('import_then_write', { ...side.names, n: n(count - ofSecond), m: n(ofSecond) })}
              </p>
            )}
            {secondary('import_back', () => {
              if (state.opens !== null) void session.backToOpens()
              else void (state.fixes === null ? session.toQuestions() : session.backToFixes())
            })}
            {primary(
              isLast ? t('import_finish') : writeText(state, { t, locale }),
              () => {
                void session.write()
              },
              (toSend === 0 && !isLast) || compared?.sharing?.isAgreed === false,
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
            {/* Of one that is half undone nothing more is written. */}
            {[run, then?.run].some((one) => one?.status === 'undoing')
              ? null
              : primary(t('import_resume'), () => {
                  void session.resume()
                })}
          </>
        )
      case 'stopped':
      case 'left':
      case 'done':
        return (
          <>
            {hasParts ? secondary('import_undo', askUndo) : null}
            {props.onProposals === undefined || asked === 0
              ? null
              : secondary('import_to_proposals', () => {
                  close()
                  props.onProposals?.()
                })}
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
        {(screen === 'columns' && !isChoosing) || phase === 'compared' ? (
          <ThenNotes {...{ t, locale, setup, side, state }} />
        ) : null}
        {screen === 'columns' && mapping !== null && !isChoosing ? (
          <ColumnsStep {...{ ...list, mapping, isPressed, isBrief, askOwners, side }} />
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
          <ComparedStep {...{ ...list, compared, onAnswered, side, secondList: second }} />
        ) : null}
        {screen === 'end' ? (
          isUndoAsked ? (
            <UndoTold
              {...{ t, locale, changedSince: state.undo?.changedSince ?? 0 }}
              proposals={state.undo?.proposals}
            />
          ) : (
            <>
              <End
                {...{ t, locale, n, state, names: side?.names ?? null }}
                checks={
                  phase === 'done' ? (
                    <FilledChecks {...{ t, locale, records, projectId, setup }} />
                  ) : null
                }
                download={
                  isListed ? (
                    <ProblemsDownload {...{ ...list, compared, secondList: second }} />
                  ) : null
                }
                lists={
                  isListed ? (
                    <>
                      <Conflicts {...{ ...list, compared }} />
                      <RefusedList {...{ ...list, compared }} />
                      <RedList {...{ ...list, compared }} />
                      <LeftList {...{ ...list, compared }} />
                    </>
                  ) : null
                }
                secondLists={
                  !isListed || second?.second === undefined ? null : (
                    <>
                      <WaitingList {...{ ...second, second: second.second }} />
                      <Conflicts {...second} />
                      <RefusedList {...second} />
                      <RedList {...second} />
                      <LeftList {...second} />
                    </>
                  )
                }
              />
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
/** What is asked and answered: another one with every answer. */
const saidIn = ({ mapping, questions, then }: ImportState): readonly unknown[] => [
  ...[mapping, questions, then?.questions ?? null],
]

/** What is not said yet, when somebody wants to go on. */
const hasSpellingNews = ({ spellings }: QuestionsView): boolean =>
  newSpellings(spellings).length + spellings.misfits.length > 0

function openText(state: ImportState, nameOf: (path: string) => string, t: Translate): string {
  const { mapping, questions, then } = state
  if (questions !== null) return t('import_not_answered')
  if (mapping?.known?.kind === 'several') return t('import_known_choose')
  if (mapping === null || mapping.key.kind === 'ready') {
    const isTwice = mapping?.columns.some((one) => one.isTwice && !one.isSaid) === true
    const isAgain = mapping?.columns.some((one) => one.isAgain && !one.isSaid) === true
    if (isTwice) return t('import_twice_open')
    if (mapping?.owner?.kind === 'all' && mapping.owner.chosen === null)
      return t('import_owner_open')
    const isOfSecond = then?.mapping?.columns.some((one) => one.isAgain && !one.isSaid) === true
    return t(isAgain || isOfSecond ? 'import_again_open' : 'import_elsewhere_open')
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
