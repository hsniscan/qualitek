import type { AppliedCard, CardDesign, CardEffect, CardRequest } from '../api/card-design-client.ts'
import { createAgreedChange } from '../table-design/agreed-change.ts'
import {
  canRemove,
  editingOf,
  editingWith,
  newEditing,
  withEdited,
  withOff,
  withoutBox,
  withShifted,
  wrongEditing,
} from './box-draft.ts'
import { createCardDesk } from './card-desk.ts'
import {
  boxesIn,
  chosenOf,
  isMoved,
  requestOf,
  withHidden,
  withMoved,
  withNew,
  wrongIn,
  type CardDraft,
} from './card-draft.ts'
import type { CardRun, CardRunOptions, CardSeen, Stage } from './card-state.ts'
import { createCardUndo } from './card-undo.ts'

// What "Kartı düzenle" does, without its looks (decision 0032, 7c). It is arranged here alone until somebody asks what it
// would do; asking, reading that and agreeing to it is the way of every change for everybody (table-design/agreed-change.ts).

const AS_IT_IS = { is: 'as_it_is' } as const

export function createCardRun(options: CardRunOptions): CardRun {
  const desk = createCardDesk(options, (last) => {
    takeBack.wasRead(last)
  })
  const { seen, set, turnTo, read, toCard } = desk
  const takeBack = createCardUndo(desk, options)

  /** What stands on this page, where something can be done with it; null: not now. */
  const at = (
    wanted: Stage,
  ): (CardSeen & { readonly design: CardDesign; readonly draft: CardDraft }) | null => {
    const now = seen()
    const { stage, work, design, draft } = now
    if (stage !== wanted || work !== null || design === null || draft === null) return null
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
      const isLost = carried !== null && carried.lost.length + carried.lostBoxes.length > 0
      const said = isLost ? ({ is: 'carried', ...carried, isAgain: false } as const) : AS_IT_IS
      toCard({ said, carried: null })
      return null
    },
    show: (_, effect, isAgain) => {
      const { carried } = seen()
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
  const toBox = (editing: CardSeen['editing']): void => {
    if (editing === null) return
    // What they see of the card stays what it is.
    desk.giveUpReading()
    turnTo('box', { editing })
  }

  return {
    seen,
    subscribe: desk.subscribe,
    open: () => {
      const { stage, work, isShut } = seen()
      if (isShut || work !== null) return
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
      const now = at('card')
      if (now === null) return
      const draft = withOff(now.draft, key, isOff)
      // What is in a closed one is not on the page any more: nobody sees that it is chosen.
      const own = boxesIn(draft).find((box) => box.key === key)?.fields ?? []
      const chosen = isOff ? now.chosen.filter((name) => !own.includes(name)) : now.chosen
      set({ draft, chosen, said: null })
    },
    shift: (key, way) => {
      const now = at('card')
      if (now !== null) set({ draft: withShifted(now.draft, key, way), said: null })
    },
    edit: (key, by) => {
      const now = at('card')
      if (now !== null) toBox(editingOf(now.design, now.draft, key, by))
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
      const shut = boxesIn(next.draft).flatMap(({ isOff, fields }) => (isOff ? fields : []))
      const left = editing.key === null ? [] : chosen.filter((name) => !shut.includes(name))
      toCard({ draft: next.draft, chosen: left })
    },
    remove: () => {
      const now = at('box')
      const key = now?.editing?.key ?? null
      if (now === null || key === null || !canRemove(now.design, now.draft, key)) return
      toCard({ draft: withoutBox(now.design, now.draft, key) })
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
      const { stage, work, isUnsettled } = seen()
      // It may have been done: another one would be a second change.
      if (work !== null || isUnsettled) return
      if (stage === 'name') turnTo('where', { naming: null })
      else if (stage === 'where' || stage === 'box' || stage === 'effect') toCard()
    },
    undo: takeBack.undo,
    renewed: desk.renewed,
    stop: desk.stop,
  }
}
