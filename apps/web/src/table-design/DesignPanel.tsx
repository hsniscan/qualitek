import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import { AlertBox } from '../auth/FormAlert.tsx'
import type { CellContext } from '../grid/cell-value.ts'
import { FullPanel } from '../grid/FullPanel.tsx'
import type { GridColumn, Label } from '../grid/types.ts'
import { useQuiet } from '../grid/write/use-quiet.ts'
import { useBackClosesIt } from '../ui/back.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { ChevronLeftIcon, PeopleIcon, PlusIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import '../styles/table-design.css'
import { ChangeBand } from './ChangeBand.tsx'
import { ColumnForm } from './ColumnForm.tsx'
import { ColumnPlaces } from './ColumnPlaces.tsx'
import { isTyped } from './column-draft.ts'
import { changeOf, isKept, type DesignRun, type DesignSeen } from './design-run.ts'
import { boxOf, errorOf, saidText, workText } from './design-text.ts'
import { EffectPage } from './EffectPage.tsx'
import { sayDesign, type SayDesign } from './messages-design.ts'

export interface DesignPanelProps {
  readonly context: CellContext
  /** Of the project. */
  readonly timeZone: string
  readonly run: DesignRun
  /** What the table is called. */
  readonly label: Label
  readonly columns: readonly GridColumn[]
  /** Records are also filled in in a window: the new column is not in it. */
  readonly hasForm: boolean
  /** They may not change it any more: what they typed is only read. */
  readonly isClosed: boolean
  readonly onClose: () => void
}

/** Where they want to go, and are asked first. */
type Way = 'list' | 'table'

/**
 * "Tabloyu düzenle": the columns of a table, one that is added, and what that does (decision 0031, section 2). It says
 * on every page that it is for everybody; nothing is saved before they have read what comes of it.
 */
export function DesignPanel(props: DesignPanelProps): ReactElement {
  const { context, timeZone, run, label, columns, hasForm, onClose } = props
  const { t, locale } = context
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  const { stage, turn, design, draft, effect, work, said } = seen
  const isClosed = props.isClosed || seen.isShut
  const say = sayDesign(locale)
  const formId = useId()
  const stepRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  /** The question; asked anew when the browser has closed the panel under it. */
  const [asking, setAsking] = useState<{ readonly way: Way; readonly at: number } | null>(null)
  const quiet = useQuiet()
  const { begin: hush } = quiet
  useBackClosesIt()

  // Another page has come under the finger. What was pressed twice was pressed on the one before.
  const isAsked = asking !== null
  const seenTurn = useRef(turn)
  useLayoutEffect(() => {
    if (seenTurn.current === turn) return
    seenTurn.current = turn
    hush()
  }, [turn, hush])
  // Nor may another change come under a finger that was about to take one back, or to add.
  const change = changeOf(seen)
  const offered = design === null ? undefined : (change?.undo?.patchId ?? null)
  const seenOffer = useRef(offered)
  useLayoutEffect(() => {
    const before = seenOffer.current
    seenOffer.current = offered
    if (before !== undefined && before !== offered) hush()
  }, [offered, hush])
  useEffect(() => {
    const step = stepRef.current
    const body = step?.closest('.filter-panel-body')
    if (body != null) body.scrollTop = 0
    const box = step?.querySelector<HTMLElement>('input[type="text"]')
    ;(box ?? titleRef.current)?.focus()
  }, [turn, isClosed])
  const at = boxOf(said)
  useEffect(() => {
    if (at === null) return
    const step = stepRef.current
    step?.querySelector<HTMLElement>(`input[type="${at === 'label' ? 'text' : 'radio'}"]`)?.focus()
  }, [at, said])

  const isLeaving = isKept(seen)
  useEffect(() => {
    if (!isLeaving && work === null) return undefined
    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [isLeaving, work])

  /** What is being saved is waited for; what is only asked is not. */
  const isSaving = work === 'adding' || work === 'undoing'
  const go = (way: Way): void => {
    if (way === 'list') run.drop()
    else onClose()
  }
  const leave = (way: Way): void => {
    if (isSaving) return
    if (isLeaving) setAsking((last) => ({ way, at: (last?.at ?? 0) + 1 }))
    else go(way)
  }
  const pressed = (act: () => void) => (): void => {
    if (!quiet.isNow()) act()
  }

  const title = isClosed || stage === 'list' ? 'title' : TITLES[stage]
  const isDeep = !isClosed && stage !== 'list'
  const text = said === null ? null : saidText(said, { t, locale })
  const busy = workText(seen, locale)
  return (
    <>
      <FullPanel
        isAside
        isAskedFirst
        title={say(title)}
        titleRef={titleRef}
        about={isDeep ? '' : labelText(label, locale, '')}
        closeLabel={say('close_plain')}
        onClose={() => {
          leave('table')
        }}
        above={
          isDeep ? (
            <button
              type="button"
              className="design-back"
              aria-disabled={work !== null}
              onClick={() => {
                if (work === null) leave('list')
              }}
            >
              <ChevronLeftIcon />
              {say('title')}
            </button>
          ) : null
        }
        bands={
          <>
            {isDeep || isClosed ? null : (
              <ChangeBand
                {...{ locale, timeZone, seen }}
                isQuiet={quiet.isOn}
                onUndo={(patchId) => {
                  if (!quiet.isNow()) run.undo(patchId)
                }}
              />
            )}
            <div className="columns-all design-band">
              <PeopleIcon />
              <p>
                <b>{say('for_all')}</b>
                {say('for_all_text')}
              </p>
            </div>
          </>
        }
        foot={
          <>
            {isClosed ? null : <AlertBox lines={text === null || at !== null ? [] : [text]} />}
            <p role="status" className={busy === null ? 'visually-hidden' : 'design-busy'}>
              {busy}
              {busy === null && change !== null && change.is !== 'last'
                ? say(change.is, { name: labelText(change.label, locale, '') })
                : null}
            </p>
            <Buttons
              {...{ seen, say, formId, isClosed }}
              isQuiet={quiet.isOn}
              onBack={pressed(run.back)}
              onAgree={pressed(run.agree)}
              onDrop={pressed(() => {
                leave('list')
              })}
              onLeave={pressed(() => {
                leave('table')
              })}
              onNext={(event) => {
                if (quiet.isNow()) event.preventDefault()
              }}
            />
          </>
        }
      >
        <div ref={stepRef} className="design-step">
          {isClosed ? (
            <Locked {...{ seen, say }} />
          ) : stage === 'form' && design !== null ? (
            <ColumnForm
              {...{ locale, draft, places: design.places, id: formId }}
              wrong={at === null || text === null ? null : { at, text }}
              isBusy={work !== null}
              onWrite={run.write}
              onNext={pressed(run.next)}
            />
          ) : stage === 'effect' && effect !== null ? (
            <EffectPage {...{ t, locale, draft, effect, hasForm }} />
          ) : (
            <ListPage
              {...{ say, seen, columns, context }}
              isQuiet={quiet.isOn}
              onAdd={pressed(run.begin)}
              onRead={run.open}
            />
          )}
        </div>
      </FullPanel>
      {isAsked ? (
        <Question
          key={asking.at}
          {...{ seen, say }}
          onLeave={() => {
            setAsking(null)
            go(asking.way)
          }}
          onStay={() => {
            setAsking(null)
          }}
        />
      ) : null}
    </>
  )
}

const TITLES = { form: 'add_title', effect: 'effect_title' } as const

interface ListPageProps {
  readonly say: SayDesign
  readonly seen: DesignSeen
  readonly columns: readonly GridColumn[]
  readonly context: CellContext
  readonly isQuiet: boolean
  readonly onAdd: () => void
  readonly onRead: () => void
}

function ListPage(props: ListPageProps): ReactElement {
  const { say, seen, columns, context, isQuiet, onAdd, onRead } = props
  const { design, unread, added, work } = seen
  if (unread !== null)
    return (
      <div className="design-pad">
        <AlertBox lines={[say('unread'), errorOf(unread, context)]} />
        <button type="button" className="button-secondary" onClick={onRead}>
          {say('read_again')}
        </button>
      </div>
    )
  if (design === null)
    return (
      <p role="status" className="design-pad muted">
        {say('reading')}
      </p>
    )
  return (
    <>
      <div className="design-pad">
        {design.isOutdated ? (
          <p className="design-note">{say('outdated')}</p>
        ) : (
          <button
            type="button"
            className="button-primary button-link"
            aria-disabled={isQuiet || work !== null}
            onClick={onAdd}
          >
            <PlusIcon />
            {say('add')}
          </button>
        )}
      </div>
      <ColumnPlaces {...{ columns, added, locale: context.locale, places: design.places }} />
    </>
  )
}

/** In place of everything that was read with the rights of before: what they typed, to be copied. */
function Locked({ seen, say }: Pick<ListPageProps, 'seen' | 'say'>): ReactElement {
  const { draft, isUnsettled, work } = seen
  const why = isUnsettled ? 'locked_unknown' : isTyped(draft) ? 'locked' : 'locked_plain'
  return (
    <div className="design-pad">
      {work === null ? <AlertBox lines={[say(why)]} /> : null}
      {isTyped(draft) ? <p>{say('locked_typed', { name: draft.label.trim() })}</p> : null}
    </div>
  )
}

interface ButtonsProps {
  readonly seen: DesignSeen
  readonly say: SayDesign
  readonly formId: string
  readonly isClosed: boolean
  readonly isQuiet: boolean
  readonly onBack: () => void
  readonly onAgree: () => void
  readonly onDrop: () => void
  readonly onLeave: () => void
  readonly onNext: (event: { readonly preventDefault: () => void }) => void
}

/** Under the page. For a moment after another one has come they take no press. */
function Buttons(props: ButtonsProps): ReactElement {
  const { seen, say, formId, isClosed, isQuiet, onBack, onAgree, onDrop, onLeave } = props
  const { stage, work, isUnsettled } = seen
  const isShut = isQuiet || work !== null
  if (isClosed || stage === 'list')
    return (
      <button type="button" className="button-primary" aria-disabled={isShut} onClick={onLeave}>
        {say(isClosed ? 'close_plain' : 'close')}
      </button>
    )
  if (stage === 'form')
    return (
      <>
        <button type="button" className="button-secondary" aria-disabled={isShut} onClick={onDrop}>
          {say('cancel')}
        </button>
        <button
          type="submit"
          form={formId}
          className="button-primary"
          aria-disabled={isShut}
          onClick={props.onNext}
        >
          {say('next')}
        </button>
      </>
    )
  return (
    <>
      <button
        type="button"
        className="button-secondary"
        aria-disabled={isShut || isUnsettled}
        onClick={onBack}
      >
        {say('back')}
      </button>
      <button type="button" className="button-primary" aria-disabled={isShut} onClick={onAgree}>
        {say(work === 'adding' ? 'adding' : isUnsettled ? 'add_again' : 'agree')}
      </button>
    </>
  )
}

interface QuestionProps {
  readonly seen: DesignSeen
  readonly say: SayDesign
  readonly onLeave: () => void
  readonly onStay: () => void
}

function Question({ seen, say, onLeave, onStay }: QuestionProps): ReactElement {
  const { isUnsettled, stage } = seen
  const unknown = stage === 'list' ? 'leave_unknown_undo' : 'leave_unknown_add'
  return (
    <ConfirmDialog
      title={say(isUnsettled ? 'leave_unknown_title' : 'leave_title')}
      confirmLabel={say(isUnsettled ? 'leave_unknown' : 'leave')}
      cancelLabel={say('stay')}
      pending={false}
      onConfirm={onLeave}
      onCancel={onStay}
    >
      <p>{say(isUnsettled ? unknown : 'leave_text')}</p>
    </ConfirmDialog>
  )
}
