import type { ApiError, ApiResult } from '../api/contract.ts'
import type {
  AddedColumn,
  AppliedColumn,
  ArrangedColumns,
  LayoutCounts,
  RenamedColumn,
  StandingColumn,
  TableDesign,
} from '../api/views-client.ts'
import { askPatiently } from '../modules/patience.ts'
import { askSurely } from '../modules/sure-request.ts'
import { AS_IT_IS, createArranging } from './arranging.ts'
import { createArchiveReader } from './archive-reading.ts'
import {
  columnOf,
  EMPTY_DRAFT,
  placeBeside,
  wrongIn,
  wrongName,
  wrongThere,
} from './column-draft.ts'
import { createColumnReader } from './column-reading.ts'
import { createDesk, MOST_AGAIN } from './design-desk.ts'
import {
  ARCHIVED,
  isOfName,
  isRearranged,
  LISTS,
  withoutColumn,
  type Change,
  type DesignRun,
  type DesignRunOptions,
  type DesignSeen,
  type Said,
  type Stage,
  type Work,
} from './design-state.ts'
import { layoutAfter, movedPaths } from './layout-draft.ts'
import { openedTo, rightsIn, stillOpen } from './opening.ts'
import { createTakeBack } from './take-back.ts'

// What "Tabloyu düzenle" does, without its looks (decision 0031, sections 2, 3 and 5). A change goes out twice: first to
// ask what it does, then, once the person has read that, to be done. Nothing is written by the first. What is agreed to
// is what was read: a definition that has become another one meanwhile brings them back to the summary, never past it.
// It is one and the same way for every kind of change.

type Label = Readonly<Record<string, string>>

/** What was asked about, and is agreed to: sent again as it is, it is the same request. */
interface Asked {
  readonly id: string
  readonly baseVersionId: string
  readonly change: Change
  /** Of another name: the one of before, as the summary has it. */
  readonly old: Label | null
  /** Of another arrangement: of how many columns it is, as the summary has it. */
  readonly counts: LayoutCounts | undefined
}
const isSame = (one: Change, other: Change): boolean =>
  JSON.stringify(one) === JSON.stringify(other)

type Wrong = Extract<Said, { readonly is: 'wrong' }>
const SAME_NAME: Wrong = { is: 'wrong', wrong: { at: 'label', rule: 'same' } }
/** What is on its way once it was agreed to, and what was done then. */
const SAVING = {
  add: 'adding',
  rename: 'renaming',
  archive: 'archiving',
  restore: 'restoring',
  arrange: 'arranging',
} as const
const DONE = {
  add: 'added',
  rename: 'renamed',
  archive: 'archived',
  restore: 'restored',
  arrange: 'arranged',
} as const
const countsOf = (effect: NonNullable<DesignSeen['effect']>): LayoutCounts | undefined => {
  if (!('kind' in effect) || effect.kind !== 'arrange') return undefined
  const { moved, hidden, shown } = effect
  return { moved: moved.length, hidden: hidden.length, shown: shown.length }
}
/** One name for all languages, until it is read. */
const everywhere = (name: string): Label => ({ name })

/** The list as it is once the change is made, until it is read. */
function designAfter(
  design: TableDesign,
  { versionId, field }: AppliedColumn,
  undo: NonNullable<TableDesign['undo']>,
  change: Change,
): TableDesign {
  const next = { ...design, baseVersionId: versionId, undo }
  if (change.is === 'arrange') return { ...next, layout: layoutAfter(design.layout, change) }
  // Where a column stands that was added or came back is only read.
  if (undo.is === 'add') return next
  if (undo.is === 'restore') return { ...next, archived: Math.max(0, design.archived - 1) }
  if (undo.is === 'archive') return { ...withoutColumn(next, field), archived: design.archived + 1 }
  const { label } = undo
  return {
    ...next,
    places: design.places.map((one) => (one.after === field ? { ...one, label } : one)),
    columns: design.columns.map((one) => (one.field === field ? { ...one, label } : one)),
  }
}

export function createDesignRun(options: DesignRunOptions): DesignRun {
  const { columns, at } = options
  const desk = createDesk(options, (last) => {
    takeBack.wasRead(last)
  })
  const { seen, set, turnTo, isOpen, read, shut, leave, watched } = desk
  const takeBack = createTakeBack(desk, options)
  /** They are led back to the list, which has been read by then, and the table under it is read as well. */
  const isGone = (): void => {
    const said: Said = { is: 'gone' }
    turnTo('list', { effect: null, column: null, from: null, isUnsettled: false, said })
    desk.changed()
  }
  const readColumn = createColumnReader(desk, options, isGone)
  const readArchive = createArchiveReader(desk, options)
  let asked: Asked | null = null

  /** The page a change is described on. */
  const pageOf = ({ is }: Change): Stage => {
    if (is === 'add') return 'form'
    // One column is hidden from its own page.
    if (is === 'arrange' && seen().column === null) return 'layout'
    if (is !== 'restore') return 'column'
    return seen().returning?.isNaming === true ? 'name' : 'archived'
  }
  /** What the change is made to: what is shown of it was read with this one. */
  const versionOf = ({ is }: Change): string | null => {
    const { design, archive } = seen()
    return (is === 'restore' ? archive?.list?.baseVersionId : design?.baseVersionId) ?? null
  }
  /** Reads that anew. Null: nobody waits for it any more. */
  const readFor = ({ is }: Change): Promise<ApiResult<unknown> | null> =>
    is === 'restore' ? readArchive() : read()

  /** To where it was typed. What its page shows may not have been read while something else was on its way. */
  const toPage = (change: Change, part: Partial<DesignSeen> = {}): void => {
    if (seen().stage !== pageOf(change)) turnTo(pageOf(change), { effect: null, ...part })
    else set({ work: null, isWaiting: false, ...part })
    fillPage()
    const { column, stage } = seen()
    if ((column !== null || stage === 'layout') && desk.isMissed()) void read()
    if (stage === 'archived' && desk.isMissed()) void readArchive()
  }
  /** What the page of a column shows, where that was neither read nor said to be unread. */
  const fillPage = (): void => {
    const { column } = seen()
    if (column?.page === null && !column.isReading && column.unread === null) readColumn()
  }

  const arranging = createArranging(desk, options, isGone, toPage)

  const refused = (error: ApiError, by: Work, change: Change): void => {
    const { code, keptBy: places = [] } = error
    const wrong =
      change.is === 'add' && code === 'validation_failed' ? wrongThere(change.column) : null
    const said: Said =
      wrong === null ? { is: 'refused', by, error, of: change.is } : { is: 'wrong', wrong }
    const { stage, column, returning } = seen()
    const isTaken = code === 'column_name_taken'
    if (isTaken && change.is === 'restore' && returning !== null)
      set({ returning: { ...returning, isNaming: true } })
    // Its page has heard otherwise, or nothing yet.
    if (change.is === 'archive' && (code === 'column_not_removable' || code === 'column_rejected'))
      if (column?.page != null) {
        const kept = places.map(({ labels, ...one }) => ({ ...one, labels: [...labels] }))
        const page = { ...column.page, removal: { isAllowed: false, places: kept } }
        set({ column: { ...column, page } })
      }
    // What is wrong with the name is put right where it was typed.
    if (by === 'asking' || stage !== 'effect' || isTaken) toPage(change, { said })
    else set({ work: null, isWaiting: false, said })
  }

  /** The name of what a change is made to, once it is made. */
  const labelOf = (change: Change): Label => {
    if (change.is === 'add') return everywhere(change.column.label)
    if (change.is === 'archive') return seen().column?.of.label ?? {}
    if (change.is === 'arrange') return {}
    return change.label === undefined
      ? (seen().returning?.of.label ?? {})
      : everywhere(change.label)
  }

  const finish = (
    done: AppliedColumn,
    { change, old, counts }: Pick<Asked, 'change' | 'old' | 'counts'>,
  ): void => {
    const { id: patchId, field, at: when } = done
    const { design, added, from } = seen()
    const { is } = change
    const label = labelOf(change)
    const undo = { patchId, is, label, was: old, counts, at: when, isUsed: false }
    const isGoneNow = is === 'archive' && added === field
    const moved =
      is === 'arrange' && design !== null ? { moved: movedPaths(design.layout, change) } : {}
    asked = null
    turnTo('list', {
      ...{ draft: EMPTY_DRAFT, open: [], effect: null, column: null, isUnsettled: false },
      ...{ archive: null, returning: null, arranging: null },
      done: { was: DONE[is], kind: is, label, old, counts, field, patchId, ...moved },
      added: is === 'add' ? field : isGoneNow ? null : added,
      from: is === 'rename' ? from : null,
      design: design && designAfter(design, done, undo, change),
    })
    desk.changed()
    void read()
  }

  const send = (
    { id, baseVersionId, change }: Omit<Asked, 'old' | 'counts'>,
    confirmed: boolean,
  ): Promise<ApiResult<AddedColumn | RenamedColumn | StandingColumn | ArrangedColumns>> => {
    const what = { id, baseVersionId, confirmed }
    if (change.is === 'arrange') {
      const { order, hidden, taken = [] } = change
      return options.arrange({ ...what, order, hidden, taken })
    }
    if (change.is === 'add') {
      const { column, open } = change
      // What can be opened is only said by the answer to the first: it is not a part of that question.
      return options.add({ ...what, column, ...(confirmed && open.length > 0 ? { open } : {}) })
    }
    const { field } = change
    if (change.is === 'archive') return options.archive({ ...what, field })
    const { label } = change
    if (change.is === 'rename') return options.rename({ ...what, field, label: change.label })
    return options.restore({ ...what, field, ...(label === undefined ? {} : { label }) })
  }

  /** The same of one that is to come back, of the list of those that were taken away. */
  const isReturnable = ({ field, label }: Extract<Change, { readonly is: 'restore' }>): boolean => {
    const { archive, returning } = seen()
    const of = archive?.list?.columns.find((one) => one.field === field)
    if (of === undefined || returning === null) {
      turnTo('archived', { effect: null, returning: null, from: null, said: { is: 'returned' } })
      desk.changed()
      return false
    }
    const isUnnamed = of.isNameTaken && label === undefined && !returning.isNaming
    if (isUnnamed) turnTo('name', { effect: null, returning: { ...returning, of, isNaming: true } })
    else set({ returning: { ...returning, of } })
    return !isUnnamed
  }
  /**
   * What is asked for, of the table as it was read last; null: that cannot be asked for any more, which is said. Only an
   * arrangement is another one then, for it is of every column there is.
   */
  const changeNow = (change: Change, design: TableDesign): Change | null => {
    const { places, columns: all } = design
    if (change.is === 'arrange') return arranging.now(change, design)
    if (change.is === 'restore') return isReturnable(change) ? change : null
    if (change.is === 'add') {
      const { after, list } = change.column
      if (!places.some((place) => place.after === after)) {
        const draft = { ...seen().draft, after: placeBeside(at, places, columns()) }
        turnTo('form', { effect: null, draft, said: { is: 'moved' } })
        return null
      }
      if (list === undefined || design.lists?.some(({ id }) => id === list) === true) return change
      const wrong = { at: 'list', rule: 'lost' } as const
      const draft = { ...seen().draft, list: null }
      turnTo('form', { effect: null, draft, said: { is: 'wrong', wrong } })
      return null
    }
    const now = all.find(({ field }) => field === change.field)
    if (now === undefined) {
      isGone()
      return null
    }
    if (change.is === 'archive') return change
    if (!Object.values(now.label).every((name) => name === change.label)) return change
    // Somebody else has given it that name meanwhile.
    toPage(change, { said: SAME_NAME })
    return null
  }

  /** What it does, of the definition as it is by now. `isAgain`: they were shown another summary before. */
  const ask = async (wanted: Change, isAgain: boolean): Promise<void> => {
    let change = wanted
    let id = asked !== null && isSame(asked.change, change) ? asked.id : crypto.randomUUID()
    for (let left = MOST_AGAIN; ; left -= 1) {
      const { design } = seen()
      const now = design && changeNow(change, design)
      if (now === null) return
      if (!isSame(now, change)) id = crypto.randomUUID()
      change = now
      const baseVersionId = versionOf(change)
      if (baseVersionId === null) return
      const what = { id, baseVersionId, change }
      const result = await askPatiently(
        watched(() => send(what, false)),
        isOpen,
      )
      if (result === null) return
      if (desk.isRefusedAll()) {
        shut()
        return
      }
      if (result.ok) {
        // It was done after all, by a request whose answer was lost.
        if (result.data.result === 'applied') {
          finish(result.data.change, { change, old: asked?.old ?? null, counts: asked?.counts })
          return
        }
        const { effect } = result.data
        const { arranging: held, open: wantedOpen } = seen()
        const isOfNew = change.is === 'add' && !('kind' in effect)
        const { open, lost } = stillOpen(wantedOpen, isOfNew ? (effect.outside ?? []) : [])
        const said: Said | null = held?.isCarried === true ? { is: 'carried' } : null
        // Without what cannot be opened any more it is another request.
        const less =
          change.is === 'add' && lost.length > 0
            ? { id: crypto.randomUUID(), change: { ...change, open: rightsIn(open) } }
            : {}
        const again: Said | null = isAgain ? { is: 'again' } : said
        asked = {
          ...what,
          ...less,
          old: isOfName(effect) ? effect.was : null,
          counts: countsOf(effect),
        }
        turnTo('effect', {
          ...{ effect, open },
          said: lost.length === 0 ? again : { is: 'unopened', roles: lost, isAgain },
          arranging: held && { ...held, isCarried: false },
        })
        // The summary says in how many records it is filled in.
        if (change.is === 'archive') fillPage()
        return
      }
      const { error } = result
      if (error.code === 'person_changed') {
        leave()
        return
      }
      if (error.code !== 'definition_changed' || left === 0) {
        refused(error, 'asking', change)
        return
      }
      const read = await readFor(change)
      if (read === null) return
      if (!read.ok) {
        refused(read.error, 'asking', change)
        return
      }
    }
  }

  /** What is asked for on the page they are on; what is wrong with it is said there. */
  const described = (): Change | Wrong | null => {
    const { stage, draft, open, column, returning, arranging: held } = seen()
    if (stage === 'layout' && held !== null) return { is: 'arrange', ...held.draft }
    if (stage === 'form') {
      const [wrong, asks] = [wrongIn(draft), columnOf(draft)]
      if (wrong !== null) return { is: 'wrong', wrong }
      return asks === null ? null : { is: 'add', column: asks, open: rightsIn(open) }
    }
    if (stage === 'name' && returning !== null) {
      const { field } = returning.of
      const label = returning.name.trim()
      const wrong = wrongName(label)
      if (wrong !== null) return { is: 'wrong', wrong }
      // Its own name, which may be free again by now: it comes back as it was.
      return label === returning.given.trim()
        ? { is: 'restore', field }
        : { is: 'restore', field, label }
    }
    if (stage !== 'column' || column === null || column.of.field === null) return null
    const label = column.name.trim()
    const wrong = wrongName(label)
    if (wrong !== null) return { is: 'wrong', wrong }
    return label === column.given.trim()
      ? SAME_NAME
      : { is: 'rename', field: column.of.field, label }
  }
  /** The name is that of the column, as far as this page has heard: it is asked what it is called by now. */
  const askAnew = async (): Promise<void> => {
    const now = await read()
    if (now === null || seen().isShut) return
    const { column, stage } = seen()
    if (column === null || stage !== 'column') return
    if (!now.ok) {
      refused(now.error, 'asking', {
        is: 'rename',
        field: column.of.field ?? '',
        label: column.name,
      })
      return
    }
    if (!now.data.columns.some(({ field }) => field === column.of.field)) {
      isGone()
      return
    }
    const what = described()
    if (what?.is === 'rename') await ask(what, false)
    else set({ work: null, isWaiting: false, said: what?.is === 'wrong' ? what : null })
  }

  /** To the form, with the list they are at. */
  const takeList = (): void => {
    const { draft, picking: list } = seen()
    if (list === null) set({ said: { is: 'wrong', wrong: { at: 'list', rule: 'unlisted' } } })
    else turnTo('form', { draft: { ...draft, list }, picking: null, from: LISTS })
  }

  const askFor = (change: Change): void => {
    set({ work: 'asking', said: null })
    void ask(change, false)
  }
  const next = (): void => {
    if (seen().work !== null) return
    if (seen().stage === 'lists') {
      takeList()
      return
    }
    const what = described()
    if (what === null) return
    if (what === SAME_NAME) {
      set({ work: 'asking', said: null })
      void askAnew()
      return
    }
    if (what.is === 'wrong') {
      set({ said: what })
      return
    }
    if (what.is === 'arrange' && !isRearranged(seen())) {
      set({ said: AS_IT_IS })
      return
    }
    // Back on the form they are at its top.
    if (what.is === 'add') set({ from: null })
    askFor(what)
  }

  const save = async (what: Asked): Promise<void> => {
    const { change } = what
    const by = SAVING[change.is]
    const outcome = await askSurely(
      watched(() => send(what, true)),
      seen().isUnsettled,
    )
    if (!isOpen()) return
    if (desk.isRefusedAll()) {
      shut(outcome.is === 'unknown')
    } else if (outcome.is === 'unknown') {
      const said: Said = { is: 'unknown', by }
      set({ work: null, isWaiting: false, isUnsettled: true, said })
    } else if (outcome.is === 'session') {
      set({ work: null, isWaiting: false, isUnsettled: outcome.mayBeDone })
      // That nobody is signed in whoever draws the page has heard as well.
      if (outcome.whose === 'other') leave()
    } else if (outcome.is === 'done') {
      if (outcome.data.result === 'applied') finish(outcome.data.change, what)
    } else {
      set({ isUnsettled: false })
      // The column is as it was when it was asked about: what cannot be opened any more the summary says anew.
      if (change.is === 'add' && outcome.error.code === 'validation_failed') {
        await ask(change, true)
        return
      }
      if (outcome.error.code !== 'definition_changed') {
        refused(outcome.error, by, change)
        return
      }
      const now = await readFor(change)
      if (now === null) return
      if (now.ok) await ask(change, true)
      else refused(now.error, by, change)
    }
  }

  /** Nobody knew what became of what was sent last: the table and the list say it. */
  const lookAgain = (): void => {
    desk.changed()
    void read()
  }

  /** Opens the page of a column. */
  const show = (place: string): void => {
    const { stage, work, design, isUnsettled: wasUnsettled } = seen()
    if (stage !== 'list' || work !== null || design === null || design.isOutdated) return
    const of = design.columns.find((one) => one.place === place)
    if (of === undefined) return
    const given = options.nameOf(of)
    const unread = { page: null, isReading: false, unread: null }
    const column = { of, given, name: given, isTouched: false, ...unread }
    turnTo('column', { column, from: place, done: null, isUnsettled: false })
    if (wasUnsettled) lookAgain()
    readColumn()
  }
  const remove = (): void => {
    const { stage, work, column } = seen()
    const field = column?.of.field ?? null
    if (stage !== 'column' || work !== null || field === null) return
    askFor({ is: 'archive', field })
  }

  return {
    seen,
    subscribe: desk.subscribe,
    open: () => {
      void read()
    },
    begin: () => {
      const { stage, work, design, isUnsettled: wasUnsettled } = seen()
      if (stage !== 'list' || work !== null || design === null || design.isOutdated) return
      const after = placeBeside(at, design.places, columns())
      const draft = { ...EMPTY_DRAFT, after }
      turnTo('form', { draft, from: null, done: null, isUnsettled: false })
      if (wasUnsettled) lookAgain()
    },
    write: (part) => {
      const { stage, work, draft } = seen()
      if (stage !== 'form' || work !== null) return
      set({ draft: { ...draft, ...part }, said: null })
    },
    showLists: () => {
      const { stage, work, draft } = seen()
      if (stage === 'form' && work === null) turnTo('lists', { picking: draft.list })
    },
    pickList: (picking) => {
      const { stage, work } = seen()
      if (stage === 'lists' && work === null) set({ picking, said: null })
    },
    openTo: (role, may) => {
      const { stage, work, effect, open: before, isUnsettled } = seen()
      // While it is on its way, or nobody knows whether it was done, another choice would be a second column.
      if (stage !== 'effect' || work !== null || isUnsettled) return
      if (asked?.change.is !== 'add' || effect === null || 'kind' in effect) return
      const open = openedTo(before, effect.outside ?? [], role, may)
      if (open === before) return
      const change = { ...asked.change, open: rightsIn(open) }
      asked = { ...asked, id: crypto.randomUUID(), change }
      set({ open, said: null })
    },
    show,
    name: (name) => {
      const { stage, work, column, returning } = seen()
      if (work !== null) return
      if (stage === 'name' && returning !== null)
        set({ returning: { ...returning, name }, said: null })
      if (stage === 'column' && column !== null)
        set({ column: { ...column, name, isTouched: true }, said: null })
    },
    readColumn: () => {
      const { stage, column } = seen()
      if ((stage === 'column' || stage === 'effect') && column?.isReading === false) readColumn()
    },
    remove,
    showLayout: () => {
      const { isUnsettled: wasUnsettled } = seen()
      if (arranging.show() && wasUnsettled) lookAgain()
    },
    arrange: arranging.arrange,
    turnForAll: () => {
      const change = arranging.turned()
      if (change !== null) askFor(change)
    },
    takeAway: (place) => {
      if (seen().stage !== 'list') return
      show(place)
      remove()
    },
    showArchived: () => {
      const { stage, work, design, isUnsettled: wasUnsettled } = seen()
      if (stage !== 'list' || work !== null || design === null || design.isOutdated) return
      const archive = { list: null, isReading: true, unread: null }
      turnTo('archived', { archive, from: ARCHIVED, done: null, isUnsettled: false })
      if (wasUnsettled) lookAgain()
      void readArchive()
    },
    readArchived: () => {
      const { stage, work, archive } = seen()
      if (stage === 'archived' && work === null && archive?.isReading === false) void readArchive()
    },
    bringBack: (field) => {
      const { stage, work, archive } = seen()
      const of = archive?.list?.columns.find((one) => one.field === field)
      if (stage !== 'archived' || work !== null || of === undefined) return
      const given = options.nameOf({ label: of.label, place: field })
      set({ returning: { of, given, name: given, isNaming: false }, from: field })
      askFor({ is: 'restore', field })
    },
    next,
    agree: () => {
      const { stage, work, isShut } = seen()
      if (stage !== 'effect' || work !== null || isShut || asked === null) return
      set({ work: SAVING[asked.change.is], said: null })
      void save(asked)
    },
    back: () => {
      const { stage, work, isUnsettled } = seen()
      // It may have been done: another name would be a second change.
      if (work !== null || isUnsettled) return
      if (stage === 'lists') turnTo('form', { picking: null, from: LISTS })
      else if (stage === 'name') {
        turnTo('archived', { returning: null })
        if (desk.isMissed()) void readArchive()
      } else if (stage === 'effect' && asked !== null) toPage(asked.change)
    },
    drop: () => {
      const { work, isUnsettled: wasUnsettled, isShut, archive, design, from } = seen()
      if (work !== null) return
      asked = null
      turnTo('list', {
        ...{ draft: EMPTY_DRAFT, picking: null, open: [] },
        ...{ effect: null, column: null, isUnsettled: false },
        ...{ archive: null, returning: null, arranging: null },
        from: archive === null ? from : ARCHIVED,
      })
      if (isShut) return
      if (wasUnsettled) lookAgain()
      // The list of those taken away may have been read after that of the columns.
      else if (
        desk.isMissed() ||
        (archive?.list ?? design)?.baseVersionId !== design?.baseVersionId
      )
        void read()
    },
    undo: takeBack.undo,
    renewed: () => {
      const isOfOther = desk.renewed()
      const { stage, work } = seen()
      if (isOfOther && stage === 'archived' && work === null) void readArchive()
    },
    stop: desk.stop,
  }
}
