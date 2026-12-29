import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from 'react'
import type { CardDesignClient } from '../api/card-design-client.ts'
import type { CardDesigning } from '../card/CardPanel.tsx'
import type { CardArranging } from '../card-design/arranging.ts'
import type { CardRun } from '../card-design/card-state.ts'
import type { CellContext } from '../grid/cell-value.ts'
import type { Label } from '../grid/types.ts'
import { useLate } from '../ui/use-late.ts'
import { useLatest, type TableNow } from './window-lock.ts'

export interface CardDesignOptions {
  readonly context: CellContext
  readonly cards: CardDesignClient
  readonly projectId: string
  /** On whose behalf it is done: whose page this is, and not who is signed in by the time it is sent. */
  readonly person: string
  readonly table: TableNow
  /** Of the project. */
  readonly timeZone: string
  /** There is a card in the address. */
  readonly isCardOpen: boolean
  /** The cards are others now, or may be: the table is read anew, and the card with it. */
  readonly onRenew: () => void
  readonly onOtherPerson: () => Promise<void>
}

export interface CardDesigner {
  /** For the card, which says whether this person may. */
  readonly offer: CardDesigning
  /** While it is open: over the card, which stays where it is. */
  readonly window: ReactElement | null
}

const loadArranging = (): Promise<CardArranging> =>
  import('../card-design/arranging.ts').then((loaded) => loaded.arranging)
const NEVER = (): (() => void) => () => undefined

interface Asked {
  readonly type: string
  readonly label: Label
}
interface Open extends Asked {
  /** Another panel for another opening: nothing of the one before is in it. */
  readonly id: string
  readonly run: CardRun
}

/** "Kartı düzenle": the panel in which a card is arranged for everybody in the project (decision 0032, 7c). */
export function useCardDesign(options: CardDesignOptions): CardDesigner {
  const { context, cards, projectId, person, table, timeZone, isCardOpen } = options
  const { onRenew, onOtherPerson } = options
  const { view, isClosed } = table
  const { t, locale } = context
  /** What the panel takes is on its way: for this card. */
  const [asked, setAsked] = useState<Asked | null>(null)
  const [open, setOpen] = useState<Open | null>(null)
  /** The session was somebody else's, and nobody could say whose it is, or it is theirs again. */
  const [isOfOther, setIsOfOther] = useState(false)
  const latest = useLatest({ onRenew })
  const isHere = useRef(true)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])
  const { part, hasFailed } = useLate(
    loadArranging,
    { isNear: false, isWanted: asked !== null },
    () => {
      setAsked(null)
    },
  )
  const run = open?.run
  const seen = useSyncExternalStore(run?.subscribe ?? NEVER, () => run?.seen() ?? null)
  /** Its page is closed, and what was done is said on the card. */
  const isDone = seen?.stage === 'done'

  const begin = ({ type, label }: Asked, { createCardRun }: CardArranging): void => {
    setIsOfOther(false)
    if (open?.type === type && !open.run.seen().isShut) {
      open.run.open()
      return
    }
    const own = createCardRun({
      read: () => cards.design(projectId, type, person),
      arrange: (what) => cards.arrange(projectId, type, { ...what, person }),
      revert: (what) => cards.revert(projectId, type, { ...what, person }),
      onChanged: () => {
        latest.current.onRenew()
      },
      onOtherPerson: () => {
        setOpen(null)
        void onOtherPerson().then(() => {
          // Whoever is here now has another page.
          if (!isHere.current) return
          setIsOfOther(true)
          // What was sent last may be done: the card shows whether it is.
          if (own.seen().isUnsettled) latest.current.onRenew()
        })
      },
    })
    own.open()
    setOpen({ id: crypto.randomUUID(), run: own, type, label })
  }
  const beginning = useLatest(begin)
  useEffect(() => {
    if (asked === null || part === null) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what it takes has only arrived now
    setAsked(null)
    beginning.current(asked, part)
  }, [asked, part, beginning])

  // The table was read anew, and the card with it.
  const seenView = useRef(view)
  useEffect(() => {
    if (seenView.current === view) return
    seenView.current = view
    run?.renewed()
  }, [view, run])
  useEffect(() => () => run?.stop(), [run])

  const close = useCallback((): void => {
    // What was sent last may be done: the card shows whether it is.
    if (run?.seen().isUnsettled === true) latest.current.onRenew()
    setOpen(null)
  }, [run, latest])
  // What was said on the card goes with it.
  const isLeft = isDone && !isCardOpen
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the card was closed, which is told by the address
    if (isLeft) close()
  }, [isLeft, close])
  // The button they came from is another one when the card was read anew: nothing has given it the focus back.
  const wasOpen = useRef(false)
  const isOpen = open !== null && !isDone
  useLayoutEffect(() => {
    if (wasOpen.current && !isOpen && document.activeElement === document.body)
      document.querySelector<HTMLElement>('.record-card h2')?.focus()
    wasOpen.current = isOpen
  }, [isOpen])

  const onOpen = (type: string, label: Label): void => {
    if (part === null) setAsked({ type, label })
    else begin({ type, label }, part)
  }
  const done = isDone ? seen.done : null
  const note =
    hasFailed || isOfOther ? (
      <p role="alert" className="record-stale">
        {t(isOfOther ? 'error_person_changed' : 'table_add_failed')}
      </p>
    ) : null
  return {
    offer: {
      onOpen,
      of: note === null ? (open?.type ?? null) : null,
      strip:
        note ??
        (isDone && open !== null && part !== null ? (
          <part.SavedStrip {...{ t, locale, run: open.run, label: open.label }} />
        ) : null),
      said:
        isDone && open !== null && part !== null
          ? (part.doneText(seen, open.label, locale) ?? '')
          : '',
      newTab:
        done?.was === 'arranged' && done.newTab !== null
          ? { id: done.patchId, name: done.newTab }
          : null,
    },
    window:
      open === null || isDone || part === null ? null : (
        <part.CardDesignPanel
          key={open.id}
          {...{ t, locale, timeZone, isClosed, onClose: close }}
          {...{ run: open.run, label: open.label }}
        />
      ),
  }
}
