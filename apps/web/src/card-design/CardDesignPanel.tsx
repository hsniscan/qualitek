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
import { canRemove } from './box-draft.ts'
import { BoxPage } from './BoxPage.tsx'
import { CardEffectPage } from './CardEffectPage.tsx'
import { boxesIn, shownCard } from './card-draft.ts'
import { isChanged, type CardRun, type CardSeen } from './card-state.ts'
import {
  boxText,
  doneText,
  placeText,
  saidText,
  tabText,
  workText,
  type Words,
} from './card-text.ts'
import { tabsDone } from './moved-boxes.ts'
import { LastChange } from './LastChange.tsx'
import { sayCardDesign, sayCount } from './messages-card-design.ts'
import { NamePage } from './NamePage.tsx'
import { isNewTab, isTabChanged } from './tab-draft.ts'
import { TabPage } from './TabPage.tsx'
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
  const { stage, turn, design, draft, chosen, naming, editing, tab, effect } = seen
  const { work, said, unread } = seen
  const isClosed = props.isClosed || seen.isShut
  const isOutdated = design?.isOutdated === true
  const say = sayCardDesign(locale)
  const formId = useId()
  const stepRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const moveRef = useRef<HTMLButtonElement>(null)
  /** What was done on this page last, for a screen reader: the fields have gone from where they were. */
  const [told, setTold] = useState('')
  const isNewBox = editing !== null && editing.key === null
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
  /** How far down they were on the card, and on the page of a tab, when they left it. */
  const depth = useRef({ card: 0, tab: 0 })
  /** "Sekmeyi kaldır" stands on the page itself: a second press on it is none on what of the card lies there now. */
  const [isStill, setIsStill] = useState(false)
  const [isTabAsked, setIsTabAsked] = useState(false)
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
    const isBack =
      before !== stage &&
      (stage === 'card' || stage === 'where' || (stage === 'tab' && before === 'box'))
    const down = isBack ? depth.current[stage === 'tab' ? 'tab' : 'card'] : 0
    if (scroller !== null) scroller.scrollTop = down
    // The list takes the focus itself.
    if (stage === 'where') return
    const step = stepRef.current
    const target =
      box === null
        ? null
        : step?.querySelector<HTMLElement>(`[data-box="${box}"], [data-tab="${box}"]`)
    // Of what is there everything can be changed: no keyboard of a phone comes over it.
    const now = run.seen()
    const isOld = stage === 'tab' ? now.tab?.first === null : now.editing?.key != null
    const first = target ?? (isOld ? null : step?.querySelector<HTMLElement>('input[type="text"]'))
    if (first == null) titleRef.current?.focus({ preventScroll: true })
    else first.focus()
  }, [turn, stage, isClosed, run])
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
  const leavePage = (act: () => void): void => {
    depth.current[stage === 'tab' ? 'tab' : 'card'] = body()?.scrollTop ?? 0
    setTold('')
    setIsStill(false)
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

  /** What the page calls a box. */
  const nameOf = (key: string, from = run.seen().draft): string => {
    const all = design === null || from === null ? [] : boxesIn(shownCard(design, from))
    return boxText(key, all.find((one) => one.key === key) ?? { label: null }, locale)
  }
  const edit = (key: string, now: string): void => {
    // It has no name to be written over: they give it one, or leave it so.
    const own = design === null ? undefined : boxesIn(design).find(({ id }) => id === key)
    const isNamed = own === undefined || own.label !== null || key === 'parents'
    leavePage(() => {
      run.edit(key, {
        name: isNamed || now !== say('unnamed') ? now : '',
        called: isNamed && own !== undefined ? boxText(key, own, locale) : '',
      })
    })
  }
  const shift = (key: string, way: -1 | 1, now: string): void => {
    run.shift(key, way)
    const tab = run.seen().draft?.tabs.find(({ boxes }) => boxes.some((one) => one.key === key))
    const over = tab?.boxes[tab.boxes.findIndex((one) => one.key === key) - 1]
    const place = placeText(over === undefined ? null : nameOf(over.key), locale)
    setTold(say('was_placed', { name: now, place }))
  }
  const editTab = (key: string, now: string): void => {
    const own = design?.tabs.find(({ id }) => id === key)
    leavePage(() => {
      run.editTab(key, { name: now, called: own === undefined ? '' : tabText(own, locale) })
    })
  }
  /** The tab is as the page has it: they look at it on the card next. */
  const keepTab = (): void => {
    const before = new Set(tab?.from.draft.tabs.map(({ key }) => key))
    run.keepTab()
    const now = run.seen()
    if (now.stage !== 'card' || now.draft === null) return
    setTold('')
    landing.current = tab?.key ?? now.draft.tabs.find(({ key }) => !before.has(key))?.key ?? null
  }
  const removeTab = (called: string): void => {
    const own = draft?.tabs.find(({ key }) => key === tab?.key)?.boxes.map(({ key }) => key) ?? []
    run.removeTab()
    const now = run.seen()
    if (now.stage !== 'card' || now.draft === null) return
    const left = boxesIn(now.draft).map(({ key }) => key)
    landing.current = own.find((key) => left.includes(key)) ?? null
    setIsStill(true)
    setTold(say('was_removed_tab', { name: called }))
  }
  const backToCard = (): void => {
    setIsTabAsked(false)
    setTold('')
    landing.current = tab?.key ?? null
    // As below "Sekmeyi kaldır": what of the card lies under the button now is not meant.
    setIsStill(true)
    run.back()
  }
  /** Back to where the box is that they came from. */
  const backToBox = (): void => {
    landing.current = editing?.key ?? null
    run.back()
  }

  const name = labelText(label, locale, '')
  const editedTab =
    editing === null || design === null || draft === null
      ? undefined
      : shownCard(design, draft).tabs.find(({ key }) => key === editing.tab)
  const title =
    isClosed || (stage !== 'effect' && stage !== 'box' && stage !== 'tab')
      ? 'title'
      : stage === 'effect'
        ? 'effect_title'
        : stage === 'tab'
          ? tab !== null && isNewTab(tab)
            ? 'name_tab'
            : 'edit_tab_title'
          : isNewBox
            ? 'new_title'
            : 'edit_title'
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
  /** Sends the page they write on. */
  const submit = (words: string): ReactElement => (
    <button
      type="submit"
      form={formId}
      className="button-primary"
      aria-disabled={isShut}
      onClick={(event) => {
        if (quiet.isNow()) event.preventDefault()
      }}
    >
      {words}
    </button>
  )

  return (
    <>
      <FullPanel
        isAside
        isAskedFirst
        title={say(title)}
        titleRef={titleRef}
        about={
          editedTab === undefined
            ? say('about', { name })
            : say('about_tab', { name, tab: tabText(editedTab, locale) })
        }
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
                {submit(say('make'))}
              </>
            ) : stage === 'box' && editing !== null ? (
              <>
                {editing.key !== null && canRemove(design, draft, editing.key) ? (
                  <button
                    type="button"
                    className="button-secondary card-remove"
                    aria-disabled={isShut}
                    onClick={pressed(() => {
                      const gone = nameOf(editing.key ?? '')
                      run.remove()
                      setTold(say('was_removed', { name: gone }))
                    })}
                  >
                    {say('remove')}
                  </button>
                ) : null}
                {isNewBox && editing.fields.length > 0 ? (
                  <b className="card-chosen">
                    {sayCount(locale, 'picked_foot', editing.fields.length)}
                  </b>
                ) : null}
                {button('secondary', say('cancel'), backToBox)}
                {submit(say(isNewBox ? 'add' : 'make'))}
              </>
            ) : stage === 'tab' && tab !== null ? (
              <>
                {button('secondary', say('cancel'), () => {
                  if (isTabChanged(tab, draft)) setIsTabAsked(true)
                  else backToCard()
                })}
                {submit(say('make'))}
              </>
            ) : chosen.length === 0 ? (
              <>
                <button
                  type="button"
                  className="button-secondary card-new"
                  aria-disabled={isShut}
                  onClick={pressed(() => {
                    leavePage(run.newTab)
                  })}
                >
                  {say('add_tab')}
                </button>
                {button('secondary', say('cancel'), onLeave)}
                {button('primary', say('next'), () => {
                  leavePage(run.next)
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
                    leavePage(run.where)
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
              {unread === null || (stage !== 'card' && stage !== 'where') ? null : (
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
                <CardEffectPage {...{ t, locale, effect }} done={tabsDone(design, draft, effect)} />
              ) : stage === 'name' && naming !== null ? (
                <NamePage
                  {...{ t, locale, design, draft, chosen, naming, wrong }}
                  id={formId}
                  onWrite={run.write}
                  onMake={pressed(() => {
                    land(run.make)
                  })}
                />
              ) : stage === 'box' && editing !== null ? (
                <BoxPage
                  {...{ locale, design, draft, editing }}
                  id={formId}
                  wrong={wrong?.text ?? null}
                  isQuiet={quiet.isOn}
                  onChange={(part) => {
                    // What was pressed twice was pressed on the card. What is typed at once, or chosen from a list
                    // that had to be opened first, is meant for this page.
                    const isPressed = part.isOff !== undefined || part.fields !== undefined
                    if (!isPressed || !quiet.isNow()) run.change(part)
                  }}
                  onKeep={pressed(() => {
                    const before = new Set(boxesIn(draft).map(({ key }) => key))
                    run.keep()
                    const now = run.seen()
                    if (now.stage === 'box' || now.draft === null) return
                    const made = boxesIn(now.draft).find(({ key }) => !before.has(key))
                    landing.current = editing.key ?? made?.key ?? null
                  })}
                />
              ) : stage === 'tab' && tab !== null ? (
                <TabPage
                  {...{ t, locale, design, draft, tab, wrong }}
                  id={formId}
                  isQuiet={quiet.isOn}
                  onChange={(part) => {
                    // As on the page of a box.
                    if (part.first?.fields === undefined || !quiet.isNow()) run.changeTab(part)
                  }}
                  onKeep={pressed(keepTab)}
                  onAdd={pressed(() => {
                    leavePage(run.addBox)
                  })}
                  onRemove={(called) => {
                    if (!quiet.isNow()) removeTab(called)
                  }}
                  onOff={(key, isOff) => {
                    if (!quiet.isNow()) run.turnOff(key, isOff)
                  }}
                  onEdit={(key, now) => {
                    if (!quiet.isNow()) edit(key, now)
                  }}
                />
              ) : (
                <ArrangePage
                  {...{ locale, design, draft, chosen }}
                  isAsking={stage === 'where'}
                  isQuiet={quiet.isOn}
                  isStill={isStill && quiet.isOn}
                  onChoose={(one, isChosen) => {
                    setTold('')
                    run.choose([one], isChosen)
                  }}
                  onOff={(key, isOff) => {
                    setTold('')
                    run.turnOff(key, isOff)
                  }}
                  onShift={shift}
                  onEdit={(key, now) => {
                    if (!quiet.isNow()) edit(key, now)
                  }}
                  onNew={(at) => {
                    if (quiet.isNow()) return
                    leavePage(() => {
                      run.editNew(at)
                    })
                  }}
                  onEditTab={(key, now) => {
                    if (!quiet.isNow()) editTab(key, now)
                  }}
                />
              )}
            </>
          )}
        </div>
      </FullPanel>
      {isTabAsked && stage === 'tab' && !isClosed ? (
        <ConfirmDialog
          title={say('leave_tab_title')}
          confirmLabel={say('leave_tab')}
          cancelLabel={say('stay')}
          pending={false}
          onConfirm={backToCard}
          onCancel={() => {
            setIsTabAsked(false)
          }}
        >
          <p>{say('leave_tab_text')}</p>
        </ConfirmDialog>
      ) : null}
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
