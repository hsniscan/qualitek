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
import type { Place } from './box-draft.ts'
import { BoxPage } from './BoxPage.tsx'
import { CardDesignFoot } from './CardDesignFoot.tsx'
import { CardEffectPage } from './CardEffectPage.tsx'
import { boxesIn, shownCard, type CardDraft } from './card-draft.ts'
import { isChanged, type CardRun } from './card-state.ts'
import { boxText, doneText, saidText, tabText, workText, type Words } from './card-text.ts'
import { tabsDone } from './moved-boxes.ts'
import { LastChange } from './LastChange.tsx'
import { sayCardDesign, sayCount } from './messages-card-design.ts'
import { NamePage } from './NamePage.tsx'
import { isNewTab, isTabChanged } from './tab-draft.ts'
import { TabPage } from './TabPage.tsx'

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

/** The focus goes there, and the page no further than it has to. */
function lookAt(field: HTMLElement): void {
  field.focus({ preventScroll: true })
  // Missing where nothing is laid out.
  if (typeof field.scrollIntoView === 'function') field.scrollIntoView({ block: 'nearest' })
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
  /** Where they go on after fields have gone from where they were: at the one that came behind them. */
  const goOn = useRef<HTMLElement | null>(null)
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
    const field = goOn.current
    goOn.current = null
    if (stage === 'card' && before === 'where' && box === null) {
      if (field === null) moveRef.current?.focus({ preventScroll: true })
      else lookAt(field)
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
  const leavePage = (act: () => void): void => {
    depth.current[stage === 'tab' ? 'tab' : 'card'] = body()?.scrollTop ?? 0
    setTold('')
    setIsStill(false)
    act()
  }
  /** The field that comes behind the last of those that are chosen; or the last one before them that is not. */
  const nextField = (): HTMLElement | null => {
    const all = [
      ...(stepRef.current?.querySelectorAll<HTMLInputElement>('.card-field input') ?? []),
    ]
    const last = all.findLastIndex(({ checked }) => checked)
    return all[last + 1] ?? all.findLast(({ checked }) => !checked) ?? null
  }
  /** Says how many have gone, and where they are now. */
  const tellMoved = (n: number, key: string, now: CardDraft): void => {
    if (design === null) return
    const tab = shownCard(design, now).tabs.find(({ boxes }) =>
      boxes.some((one) => one.key === key),
    )
    if (tab === undefined) return
    const where = { tab: tabText(tab, locale), box: nameOf(key, now) }
    setTold(sayCount(locale, 'was_moved', n, where))
  }
  /** Into a box that is there: they go on where they were. */
  const move = (key: string): void => {
    const n = chosen.length
    goOn.current = nextField()
    if (goOn.current === null) landing.current = key
    run.move(key)
    const now = run.seen()
    if (now.stage === 'card' && now.draft !== null) tellMoved(n, key, now.draft)
    else [goOn.current, landing.current] = [null, null]
  }
  /** Into a new one, which they look at next. */
  const make = (): void => {
    const n = chosen.length
    const before = new Set(draft === null ? [] : boxesIn(draft).map(({ key }) => key))
    run.make()
    const now = run.seen()
    if (now.stage !== 'card' || now.draft === null) return
    const made = boxesIn(now.draft).find(({ key }) => !before.has(key))?.key ?? null
    landing.current = made
    if (made !== null) tellMoved(n, made, now.draft)
  }
  const hide = (): void => {
    const n = chosen.length
    const field = nextField()
    run.hide()
    // The buttons under the finger are others now.
    hush()
    if (field === null) titleRef.current?.focus({ preventScroll: true })
    else lookAt(field)
    setTold(sayCount(locale, 'was_hidden', n))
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
  const put = (key: string, place: Place): boolean => {
    run.put(key, place)
    const { draft: now } = run.seen()
    const tab =
      now === draft || now === null || design === null
        ? undefined
        : shownCard(design, now).tabs.find((one) => one.key === place.tab)
    const at = { at: String(place.at + 1), n: String(tab?.boxes.length) }
    const name = nameOf(key, now)
    setTold(tab === undefined ? '' : say('was_put', { name, tab: tabText(tab, locale), ...at }))
    return tab !== undefined
  }
  const putTab = (key: string, after: string): boolean => {
    run.putTab(key, after)
    const { draft: now } = run.seen()
    const tabs = now === draft || now === null || !design ? [] : shownCard(design, now).tabs
    const at = tabs.findIndex((one) => one.key === key)
    const tab = tabs[at]
    const place = { at: String(at + 1), n: String(tabs.length) }
    setTold(tab === undefined ? '' : say('was_put_tab', { name: tabText(tab, locale), ...place }))
    return tab !== undefined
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
  const wrong =
    said?.is === 'wrong' && stage !== 'card'
      ? { at: said.wrong.at, text: saidText(said, props) }
      : null
  const text = said === null || wrong !== null ? null : saidText(said, props)
  const busy = workText(seen, locale)
  const isPlain = isClosed || isOutdated || design === null || draft === null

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
          <CardDesignFoot
            {...{ t, locale, run, seen, quiet, isClosed, isPlain, isNewBox, formId, moveRef, text }}
            onLeave={onLeave}
            told={busy ?? (told === '' ? doneText(seen, label, locale) : told)}
            isBusy={busy !== null}
            onLeavePage={leavePage}
            onRemove={() => {
              const gone = nameOf(editing?.key ?? '')
              run.remove()
              setTold(say('was_removed', { name: gone }))
            }}
            onBackToBox={backToBox}
            onBackFromTab={() => {
              if (tab !== null && draft !== null && isTabChanged(tab, draft)) setIsTabAsked(true)
              else backToCard()
            }}
            onHide={hide}
            onMove={move}
          />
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
                  onMake={() => {
                    if (!quiet.isNow()) make()
                  }}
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
                  onKeep={() => {
                    if (quiet.isNow()) return
                    const before = new Set(boxesIn(draft).map(({ key }) => key))
                    run.keep()
                    const now = run.seen()
                    if (now.stage === 'box' || now.draft === null) return
                    const made = boxesIn(now.draft).find(({ key }) => !before.has(key))
                    landing.current = editing.key ?? made?.key ?? null
                  }}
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
                  onKeep={() => {
                    if (!quiet.isNow()) keepTab()
                  }}
                  onAdd={() => {
                    if (!quiet.isNow()) leavePage(run.addBox)
                  }}
                  onRemove={(called) => {
                    if (!quiet.isNow()) removeTab(called)
                  }}
                  onOff={(key, isOff) => {
                    if (!quiet.isNow()) run.turnOff(key, isOff)
                  }}
                  onPut={put}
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
                  onPut={put}
                  onPutTab={putTab}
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
