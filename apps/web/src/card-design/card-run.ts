import type { AppliedCard, CardEffect, CardRequest } from '../api/card-design-client.ts'
import { createAgreedChange } from '../table-design/agreed-change.ts'
import {
  canRemove,
  editingOf,
  editingWith,
  newEditing,
  withEdited,
  withOff,
  withoutBox,
  withPut,
  wrongEditing,
  wrongPut,
} from './box-draft.ts'
import { createCardDesk, HELD } from './card-desk.ts'
import {
  chosenOf,
  isMoved,
  requestOf,
  shownCard,
  stillChosen,
  withHidden,
  withMoved,
  withNew,
  wrongIn,
} from './card-draft.ts'
import type { At, CardRun, CardRunOptions, CardSeen } from './card-state.ts'
import { createCardTabs } from './card-tabs.ts'
import { createCardUndo } from './card-undo.ts'
import { withTheirMoves } from './moved-boxes.ts'
import { withTabEdited, withTabPlaced, wrongTab } from './tab-draft.ts'

// What "Kartı düzenle" does, without its looks (decision 0032, 7c). It is arranged here alone until somebody asks what it
// would do; asking, reading that and agreeing to it is the way of every change for everybody (table-design/agreed-change.ts).

const AS_IT_IS = { is: 'as_it_is' } as const

export function createCardRun(options: CardRunOptions): CardRun {
  const desk = createCardDesk(options, (last) => {
    takeBack.wasRead(last)
  })
  const { seen, set, turnTo, read, toCard } = desk
  const takeBack = createCardUndo(desk, options)

  const at: At = (...pages) => {
    const now = seen()
    const { stage, work, design, draft } = now
    if (!pages.includes(stage) || work !== null || design === null || draft === null) return null
    return design.isOutdated ? null : { ...now, design, draft }
  }

  const agreed = createAgreedChange<CardRequest, CardEffect, AppliedCard>({
    desk,
    read,
    send: ({ change, ...asked }, confirmed): ReturnType<typeof options.arrange> =>
      options.arrange({ ...asked, ...change, confirmed }),
    now: () => {
      const { design, draft, carried } = seen()
      if (design === null || draft === null) return null
      if (isMoved(design, draft))
        return { change: requestOf(draft), baseVersionId: design.baseVersionId }
      // Nothing is left of it on the card as it is by now.
      const isLost =
        carried !== null &&
        [carried.lost, carried.lostBoxes, carried.lostTabs].some((all) => all.length > 0)
      const said = isLost ? ({ is: 'carried', ...carried, isAgain: false } as const) : AS_IT_IS
      toCard({ said, carried: null })
      return null
    },
    show: (_, told, isAgain) => {
      const { design, draft, carried } = seen()
      const effect = design && draft ? withTheirMoves(design, draft, told) : told
      const again = isAgain ? ({ is: 'again' } as const) : null
      const said = carried === null ? again : ({ is: 'carried', ...carried, isAgain } as const)
      turnTo('effect', { effect, said, carried: null })
    },
    finish: ({ id: patchId }, { tabs }, effect) => {
      const isKept = ({ boxes }: CardRequest['tabs'][number]): boolean =>
        boxes.some(({ fields }) => fields.length > 0)
      const newTab = tabs.find((tab) => tab.id === null && isKept(tab))?.label ?? null
      turnTo('done', {
        ...{ design: null, draft: null, chosen: [], effect: null, carried: null },
        ...{ done: { was: 'arranged', patchId, effect, newTab }, isUnsettled: false },
      })
      desk.changed()
    },
    refused: (error, _, isAgreed) => {
      const said = { is: 'refused', by: isAgreed ? 'saving' : 'asking', error } as const
      if (isAgreed) set({ work: null, isWaiting: false, said })
      else toCard({ said })
    },
    isShownAnew: () => false,
    // What this person is told is something else by now, though the definition may be the same one.
    isReadAnew: ({ code }) => code === 'definition_changed' || code === 'validation_failed',
    unknown: () => {
      const said = { is: 'unknown', by: 'saving' } as const
      set({ work: null, isWaiting: false, isUnsettled: true, said })
    },
  })

  /** Where they were on their way to a box. */
  const toBox = (editing: CardSeen['editing'], part: Partial<CardSeen> = {}): void => {
    if (editing === null) return
    // What they see of the card stays what it is.
    desk.giveUpReading()
    turnTo('box', { ...part, editing })
  }
  /** Back to where they came to the box from. */
  const leaveBox = (part: Partial<CardSeen> = {}): void => {
    if (seen().tab === null) toCard(part)
    else turnTo('tab', { ...part, editing: null })
  }

  return {
    ...createCardTabs(desk, at, toBox),
    seen,
    subscribe: desk.subscribe,
    open: () => {
      const { stage, work, isShut } = seen()
      // The box they are at may be another one by then.
      if (isShut || work !== null || HELD.has(stage)) return
      if (stage === 'done') turnTo('card', { done: null, isUnsettled: false })
      void read()
    },
    choose: (names, isChosen) => {
      const now = at('card')
      if (now === null) return
      const { design, draft, chosen: before } = now
      const wanted = isChosen
        ? [...before, ...names]
        : before.filter((name) => !names.includes(name))
      set({ chosen: chosenOf(design, draft, wanted), said: null })
    },
    hide: () => {
      const now = at('card')
      if (now === null || now.chosen.length === 0) return
      set({ draft: withHidden(now.design, now.draft, now.chosen), chosen: [], said: null })
    },
    where: () => {
      const now = at('card')
      if (now === null || now.chosen.length === 0) return
      // The boxes they choose from stay what they are.
      desk.giveUpReading()
      turnTo('where')
    },
    move: (box) => {
      const now = at('where')
      if (now === null) return
      const draft = withMoved(now.design, now.draft, now.chosen, box)
      // There is no such box, or it holds a table.
      if (draft !== now.draft) toCard({ draft, chosen: [] })
    },
    nameNew: (tab) => {
      const now = at('where')
      if (now === null) return
      if (tab !== null && !now.draft.tabs.some(({ key }) => key === tab)) return
      turnTo('name', { naming: { tab, tabName: '', boxName: '' } })
    },
    write: (part) => {
      const naming = at('name')?.naming ?? null
      if (naming !== null) set({ naming: { ...naming, ...part }, said: null })
    },
    make: () => {
      const now = at('name')
      if (now === null || now.naming === null) return
      const { design, draft, chosen, naming } = now
      const wrong = wrongIn(design, draft, chosen, naming)
      if (wrong !== null) set({ said: { is: 'wrong', wrong } })
      else toCard({ draft: withNew(design, draft, chosen, naming), chosen: [] })
    },
    turnOff: (key, isOff) => {
      const now = at('card', 'tab')
      if (now === null) return
      const draft = withOff(now.draft, key, isOff)
      set({ draft, chosen: stillChosen(now.design, draft, now.chosen), said: null })
    },
    put: (key, place) => {
      const now = at('card', 'tab')
      if (now === null) return
      const { design, draft } = now
      const wrong = wrongPut(design, draft, key, place)
      if (wrong === null) {
        set({ draft: withPut(design, draft, key, place), said: null })
        return
      }
      // There is no place to write a name in here: it is said of which box, and of which tab.
      const { tabs } = shownCard(design, draft)
      const box = tabs.flatMap(({ boxes }) => boxes).find((one) => one.key === key)
      const tab = tabs.find((one) => one.key === place.tab)
      const isNamed = wrong.rule === 'same' && box !== undefined && tab !== undefined
      set({ said: isNamed ? { is: 'not_put', box, tab } : { is: 'wrong', wrong } })
    },
    putTab: (key, after) => {
      const now = at('card')
      if (now === null) return
      set({ draft: withTabPlaced(now.design, now.draft, key, after), said: null })
    },
    edit: (key, by) => {
      const now = at('card', 'tab')
      if (now === null) return
      // The page of a box says what its tab is called by now, where it can be called so.
      const { design, tab } = now
      const isNamed = tab?.first === null && wrongTab(design, now.draft, tab) === null
      const draft = isNamed ? withTabEdited(design, now.draft, tab).draft : now.draft
      toBox(editingOf(design, draft, key, by), { draft })
    },
    editNew: (tab) => {
      const now = at('card')
      if (now !== null) toBox(newEditing(now.draft, tab, now.chosen))
    },
    change: (part) => {
      const now = at('box')
      if (now === null || now.editing === null) return
      set({ editing: editingWith(now.draft, now.editing, part), said: null })
    },
    keep: () => {
      const now = at('box')
      if (now === null || now.editing === null) return
      const { design, draft, chosen, editing } = now
      const wrong = wrongEditing(design, draft, editing)
      if (wrong !== null) {
        set({ said: { is: 'wrong', wrong } })
        return
      }
      const next = withEdited(design, draft, editing)
      const left = editing.key === null ? [] : stillChosen(design, next.draft, chosen)
      leaveBox({ draft: next.draft, chosen: left })
    },
    remove: () => {
      const now = at('box')
      const key = now?.editing?.key ?? null
      if (now === null || key === null || !canRemove(now.design, now.draft, key)) return
      const draft = withoutBox(now.design, now.draft, key)
      leaveBox({ draft, chosen: stillChosen(now.design, draft, now.chosen) })
    },
    next: () => {
      const now = at('card')
      if (now === null) return
      if (!isMoved(now.design, now.draft)) {
        set({ said: AS_IT_IS })
        return
      }
      desk.giveUpReading()
      set({ work: 'asking', said: null, done: null, isUnsettled: false })
      // Nobody knew what became of what was sent before: the card says it.
      if (now.isUnsettled) desk.changed()
      void agreed.ask(requestOf(now.draft))
    },
    agree: () => {
      const { stage, work, isShut } = seen()
      if (stage !== 'effect' || work !== null || isShut || agreed.change() === null) return
      set({ work: 'saving', said: null })
      void agreed.agree()
    },
    back: () => {
      const { stage, work, isUnsettled, tab } = seen()
      // It may have been done: another one would be a second change.
      if (work !== null || isUnsettled) return
      if (stage === 'name') turnTo('where', { naming: null })
      else if (stage === 'box') leaveBox()
      else if (stage === 'tab') toCard(tab?.from)
      else if (stage === 'where' || stage === 'effect') toCard()
    },
    undo: takeBack.undo,
    renewed: desk.renewed,
    stop: desk.stop,
  }
}
