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
import { FullPanel } from '../grid/FullPanel.tsx'
import type { Label } from '../grid/types.ts'
import { useQuiet } from '../grid/write/use-quiet.ts'
import { useLeaving } from '../table-design/use-leaving.ts'
import { useBackClosesIt } from '../ui/back.ts'
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx'
import { PeopleIcon } from '../ui/icons.tsx'
import { labelText } from '../ui/show.ts'
import '../styles/table-design.css'
import '../styles/card-design.css'
import { ArrangePage } from './ArrangePage.tsx'
import { CardEffectPage } from './CardEffectPage.tsx'
import { boxesIn } from './card-draft.ts'
import { isChanged, type CardRun, type CardSeen } from './card-state.ts'
import { doneText, saidText, workText, type Words } from './card-text.ts'
import { LastChange } from './LastChange.tsx'
import { sayCardDesign, sayCount } from './messages-card-design.ts'
import { NamePage } from './NamePage.tsx'
import { WhereList } from './WhereList.tsx'

export interface CardDesignPanelProps extends Words {
  /** Of the project. */
  readonly timeZone: string
  readonly run: CardRun
  /** What a record of the type is called. */
  readonly label: Label
  /** They have the table no more. */
  readonly isClosed: boolean
  readonly onClose: () => void
}

/**
 * "Kartı düzenle": which fields stand under which heading of a card, in which tab, and which on none (decision 0032, 7c).
 * It says on every page that it is for everybody; nothing is saved before they have read what comes of it.
 */
export function CardDesignPanel(props: CardDesignPanelProps): ReactElement {
  const { t, locale, timeZone, run, label, onClose } = props
  const seen = useSyncExternalStore(run.subscribe, run.seen)
  const { stage, turn, design, draft, chosen, naming, effect, work, said, unread } = seen
  const isClosed = props.isClosed || seen.isShut
  const isOutdated = design?.isOutdated === true
  const say = sayCardDesign(locale)
  const formId = useId()
  const stepRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const moveRef = useRef<HTMLButtonElement>(null)
  /** What was done on this page last, for a screen reader: the fields have gone from where they were. */
  const [told, setTold] = useState('')
  const quiet = useQuiet()
  const { begin: hush } = quiet
  useBackClosesIt()

  // Another page has come under the finger. What was pressed twice was pressed on the one before.
  const seenTurn = useRef(turn)
  useLayoutEffect(() => {
    if (seenTurn.current === turn) return
    seenTurn.current = turn
    hush()
  }, [turn, hush])

  /** Where the fields have gone to: they look there next. */
  const landing = useRef<string | null>(null)
  /** How far down they were on the card when they left it. */
  const depth = useRef(0)
  const body = (): Element | null => stepRef.current?.closest('.filter-panel-body') ?? null
  const seenStage = useRef(stage)
  useEffect(() => {
    const before = seenStage.current
    seenStage.current = stage
    const scroller = body()
    const box = landing.current
    landing.current = null
    if (stage === 'card' && before === 'where' && box === null) {
      moveRef.current?.focus({ preventScroll: true })
      return
    }
    const isBack = before !== stage && (stage === 'card' || stage === 'where')
    if (scroller !== null) scroller.scrollTop = isBack ? depth.current : 0
    // The list takes the focus itself.
    if (stage === 'where') return
    const step = stepRef.current
    const target = box === null ? null : step?.querySelector<HTMLElement>(`[data-box="${box}"]`)
    const first = target ?? step?.querySelector<HTMLElement>('input[type="text"]')
    if (first == null) titleRef.current?.focus({ preventScroll: true })
    else first.focus()
  }, [turn, stage, isClosed])
  const wrongAt = said?.is === 'wrong' ? said.wrong.at : null
  useEffect(() => {
    if (wrongAt !== null)
      stepRef.current?.querySelector<HTMLElement>(`[data-name="${wrongAt}"]`)?.focus()
  }, [wrongAt, said])

  const { asking, leave, ...answer } = useLeaving<null>({
    ...{ isKept: isChanged(seen) || seen.isUnsettled, work },
    go: onClose,
  })
  const onLeave = (): void => {
    if (stage === 'where' && !isClosed) run.back()
    else leave(null)
  }
  const pressed = (act: () => void) => (): void => {
    if (!quiet.isNow()) act()
  }
  const leaveCard = (act: () => void): void => {
    depth.current = body()?.scrollTop ?? 0
    setTold('')
    act()
  }
  /** After they were moved the fields are looked at where they have gone to. */
  const land = (act: () => void): void => {
    const n = chosen.length
    const before = new Set(draft === null ? [] : boxesIn(draft).map(({ key }) => key))
    act()
    const now = run.seen()
    if (now.stage !== 'card' || now.draft === null) return
    landing.current ??= boxesIn(now.draft).find(({ key }) => !before.has(key))?.key ?? null
    setTold(sayCount(locale, 'was_moved', n))
  }

  const name = labelText(label, locale, '')
  const wrong = said?.is === 'wrong' ? { at: said.wrong.at, text: saidText(said, props) } : null
  const text = said === null || wrong !== null ? null : saidText(said, props)
  const busy = workText(seen, locale)
  const isShut = quiet.isOn || work !== null
  const isPlain = isClosed || isOutdated || design === null || draft === null
  const button = (
    kind: 'primary' | 'secondary',
    words: string,
    onClick: () => void,
    isOff = false,
  ): ReactElement => (
    <button
      type="button"
      className={kind === 'primary' ? 'button-primary' : 'button-secondary'}
      aria-disabled={isShut || isOff}
      onClick={pressed(() => {
        if (!isOff) onClick()
      })}
    >
      {words}
    </button>
  )

  return (
    <>
      <FullPanel
        isAside
        isAskedFirst
        title={say(stage === 'effect' && !isClosed ? 'effect_title' : 'title')}
        titleRef={titleRef}
        about={say('about', { name })}
        closeLabel={say('close')}
        onClose={onLeave}
        bands={
          <>
            {isClosed || stage !== 'card' ? null : (
              <LastChange
                {...{ t, locale, seen, label, timeZone }}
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
                {say('for_all_text', { name })}
              </p>
            </div>
          </>
        }
        foot={
          <>
            {isClosed ? null : <AlertBox lines={text === null ? [] : [text]} />}
            <p role="status" className={busy === null ? 'visually-hidden' : 'design-busy'}>
              {busy ?? (told === '' ? doneText(seen, label, locale) : told)}
            </p>
            {isPlain ? (
              button('primary', say('close'), onLeave)
            ) : stage === 'effect' ? (
              <>
                {button('secondary', say('back'), run.back, seen.isUnsettled)}
                {button('primary', agreeText(seen, say), run.agree)}
              </>
            ) : stage === 'name' ? (
              <>
                {button('secondary', say('cancel'), run.back)}
                <button
                  type="submit"
                  form={formId}
                  className="button-primary"
                  aria-disabled={isShut}
                  onClick={(event) => {
                    if (quiet.isNow()) event.preventDefault()
                  }}
                >
                  {say('make')}
                </button>
              </>
            ) : chosen.length === 0 ? (
              <>
                {button('secondary', say('cancel'), onLeave)}
                {button('primary', say('next'), () => {
                  leaveCard(run.next)
                })}
              </>
            ) : (
              <>
                <b className="card-chosen">{sayCount(locale, 'chosen', chosen.length)}</b>
                {button(
                  'secondary',
                  say('hide'),
                  () => {
                    const n = chosen.length
                    run.hide()
                    // The buttons under the finger are others now.
                    hush()
                    titleRef.current?.focus({ preventScroll: true })
                    setTold(sayCount(locale, 'was_hidden', n))
                  },
                  chosen.every((one) => draft.hidden.includes(one)),
                )}
                <button
                  ref={moveRef}
                  type="button"
                  className="button-primary"
                  aria-haspopup="menu"
                  aria-expanded={stage === 'where'}
                  aria-disabled={isShut}
                  onClick={pressed(() => {
                    leaveCard(run.where)
                  })}
                >
                  {say('move')}
                </button>
              </>
            )}
            {stage === 'where' && !isPlain ? (
              <WhereList
                {...{ locale, design, draft, chosen }}
                isQuiet={quiet.isOn}
                onMove={(key) => {
                  if (quiet.isNow()) return
                  landing.current = key
                  land(() => {
                    run.move(key)
                  })
                }}
                onNew={(tab) => {
                  if (!quiet.isNow()) run.nameNew(tab)
                }}
                onClose={run.back}
              />
            ) : null}
          </>
        }
      >
        <div ref={stepRef} className="design-step card-step">
          {isClosed ? (
            <div className="design-pad">
              <AlertBox lines={[say(seen.isUnsettled ? 'locked_unknown' : 'locked')]} />
            </div>
          ) : (
            <>
              {unread === null || stage === 'effect' ? null : (
                <div className="design-pad">
                  <AlertBox lines={[say('unread')]} />
                  <button type="button" className="button-secondary" onClick={run.open}>
                    {say('read_again')}
                  </button>
                </div>
              )}
              {isOutdated ? (
                <div className="design-pad">
                  <div className="design-note">
                    <p>{say('outdated')}</p>
                  </div>
                </div>
              ) : design === null || draft === null ? (
                unread === null ? (
                  <p className="design-pad muted" aria-busy="true">
                    {say('reading')}
                  </p>
                ) : null
              ) : stage === 'effect' && effect !== null ? (
                <CardEffectPage {...{ t, locale, effect }} />
              ) : stage === 'name' && naming !== null ? (
                <NamePage
                  {...{ t, locale, design, draft, chosen, naming, wrong }}
                  id={formId}
                  onWrite={run.write}
                  onMake={pressed(() => {
                    land(run.make)
                  })}
                />
              ) : (
                <ArrangePage
                  {...{ locale, design, draft, chosen }}
                  isAsking={stage === 'where'}
                  onChoose={(one, isChosen) => {
                    setTold('')
                    run.choose([one], isChosen)
                  }}
                />
              )}
            </>
          )}
        </div>
      </FullPanel>
      {asking === null ? null : (
        <ConfirmDialog
          key={asking.at}
          title={say(seen.isUnsettled ? 'leave_unknown_title' : 'leave_title')}
          confirmLabel={say(seen.isUnsettled ? 'leave_unknown' : 'leave')}
          cancelLabel={say('stay')}
          pending={false}
          onConfirm={answer.go}
          onCancel={answer.stay}
        >
          <p>
            {say(
              !seen.isUnsettled
                ? 'leave_text'
                : stage === 'effect'
                  ? 'leave_unknown_save'
                  : 'leave_unknown_undo',
            )}
          </p>
        </ConfirmDialog>
      )}
    </>
  )
}

const agreeText = (
  { work, isUnsettled }: CardSeen,
  say: ReturnType<typeof sayCardDesign>,
): string => say(work === 'saving' ? 'saving' : isUnsettled ? 'again_button' : 'agree')
