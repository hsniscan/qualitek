import type { ApiError, ApiResult } from '../api/contract.ts'
import type {
  AddedColumn,
  AppliedColumn,
  ArrangedColumns,
  LayoutCounts,
  OptionsChanged,
  PlacesChanged,
  RenamedColumn,
  StandingColumn,
  TableDesign,
} from '../api/views-client.ts'
import { createAgreedChange, type Request } from './agreed-change.ts'
import { AS_IT_IS, createArranging } from './arranging.ts'
import { createArchiveReader } from './archive-reading.ts'
import {
  columnOf,
  EMPTY_DRAFT,
  placeBeside,
  withoutPlace,
  wrongIn,
  wrongName,
  wrongThere,
} from './column-draft.ts'
import { createColumnReader } from './column-reading.ts'
import { createDesk } from './design-desk.ts'
import {
  ARCHIVED,
  fieldOf,
  isOfNew,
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
import { createOptioning, type OptionSaid } from './optioning.ts'
import { openedTo, rightsIn, stillOpen } from './opening.ts'
import { newPaths } from './places-draft.ts'
import { createPlacing, EMPTY_PLACES, type PlaceSaid } from './placing.ts'
import { createTakeBack } from './take-back.ts'

// What "Tabloyu düzenle" does, without its looks (decision 0031, sections 2, 3 and 5). Every kind of change goes one and
// the same way: it is asked what it does, that is read, and it is agreed to (agreed-change.ts). Here is what a change of a
// table is, and what is shown of it.

type Label = Readonly<Record<string, string>>

type Effect = NonNullable<DesignSeen['effect']>
type Wrong = Extract<Said, { readonly is: 'wrong' }>
const SAME_NAME: Wrong = { is: 'wrong', wrong: { at: 'label', rule: 'same' } }
/** What is on its way once it was agreed to, and what was done then. */
const SAVING = {
  add: 'adding',
  rename: 'renaming',
  archive: 'archiving',
  restore: 'restoring',
  arrange: 'arranging',
  options: 'saving_options',
  places: 'saving_places',
} as const
const DONE = {
  add: 'added',
  rename: 'renamed',
  archive: 'archived',
  restore: 'restored',
  arrange: 'arranged',
  options: 'options_changed',
  places: 'places_changed',
} as const
/** Of another arrangement: of how many columns it is, as the summary has it. */
const countsOf = (effect: Effect | null): LayoutCounts | undefined => {
  if (effect === null || !('kind' in effect) || effect.kind !== 'arrange') return undefined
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
  // Where a column stands that was added or came back is only read; the options are of its page.
  if (undo.is === 'add' || undo.is === 'options' || undo.is === 'places') return next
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
  const { seen, set, turnTo, read } = desk
  const takeBack = createTakeBack(desk, options)
  /** They are led back to the list, which has been read by then, and the table under it is read as well. */
  const isGone = (): void => {
    const said: Said = { is: 'gone' }
    turnTo('list', {
      ...{ effect: null, column: null, options: null, places: null, group: null },
      ...{ from: null, isUnsettled: false, said },
    })
    desk.changed()
  }
  const readColumn = createColumnReader(desk, options, isGone)
  const readArchive = createArchiveReader(desk, options)

  /** The page a change is described on. */
  const pageOf = ({ is }: Change): Stage => {
    if (is === 'add') return 'form'
    // One column is hidden from its own page.
    if (is === 'arrange' && seen().column === null) return 'layout'
    if (is === 'options' || is === 'places') return is
    if (is !== 'restore') return 'column'
    return seen().returning?.isNaming === true ? 'name' : 'archived'
  }
  /** What the change is made to: what is shown of it was read with this one. */
  const versionOf = ({ is }: Change): string | null => {
    const { design, archive, column } = seen()
    if (is === 'options' || is === 'places') return column?.readWith ?? null
    return (is === 'restore' ? archive?.list?.baseVersionId : design?.baseVersionId) ?? null
  }
  /** Reads that anew. Null: nobody waits for it any more. */
  const readFor = ({ is }: Change): Promise<ApiResult<unknown> | null> =>
    is === 'restore'
      ? readArchive()
      : is === 'options' || is === 'places'
        ? optioning.read()
        : read()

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

  const optioning = createOptioning(desk, options, isGone, toPage)

  const placing = createPlacing(desk, options, isGone, toPage)

  const refused = (error: ApiError, by: Work, change: Change): void => {
    const { code, keptBy: places = [] } = error
    const ofPage =
      change.is === 'options'
        ? optioning.refused(error)
        : change.is === 'places'
          ? placing.refused(error)
          : null
    if (ofPage !== null) {
      toPage(change, { said: ofPage })
      return
    }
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
    if (change.is === 'archive' || change.is === 'options') return seen().column?.of.label ?? {}
    if (change.is === 'arrange') return {}
    if (change.is === 'places') return seen().column?.page?.label ?? {}
    return change.label === undefined
      ? (seen().returning?.of.label ?? {})
      : everywhere(change.label)
  }

  const finish = (done: AppliedColumn, change: Change, effect: Effect | null): void => {
    const { id: patchId, field, at: when } = done
    const { design, added, from, column } = seen()
    const { is } = change
    const label = labelOf(change)
    // Of another name: the one of before, as the summary has it.
    const old = effect !== null && isOfName(effect) ? effect.was : null
    const counts = countsOf(effect)
    const undo = { patchId, is, label, was: old, counts, at: when, isUsed: false }
    const isGoneNow = is === 'archive' && added.includes(field)
    const places = change.is === 'places' ? newPaths(change, column?.page?.places?.items ?? []) : []
    const moved =
      is === 'arrange' && design !== null ? { moved: movedPaths(design.layout, change) } : {}
    turnTo('list', {
      ...{ draft: EMPTY_DRAFT, open: [], effect: null, column: null, isUnsettled: false },
      ...{ archive: null, returning: null, arranging: null, options: null },
      ...{ places: null, group: null },
      done: { was: DONE[is], kind: is, label, old, counts, field, patchId, ...moved },
      added: is === 'add' ? [field] : places.length > 0 ? places : isGoneNow ? [] : added,
      from: is === 'rename' || is === 'options' || is === 'places' ? from : null,
      design: design && designAfter(design, done, undo, change),
    })
    desk.changed()
    void read()
  }

  const send = (
    { id, baseVersionId, change }: Request<Change>,
    confirmed: boolean,
  ): Promise<
    ApiResult<
      | AddedColumn
      | RenamedColumn
      | StandingColumn
      | ArrangedColumns
      | OptionsChanged
      | PlacesChanged
    >
  > => {
    const what = { id, baseVersionId, confirmed }
    if (change.is === 'arrange') {
      const { order, hidden, taken = [] } = change
      return options.arrange({ ...what, order, hidden, taken })
    }
    if (change.is === 'add') {
      const { column, open, group } = change
      // What can be opened is only said by the answer to the first: it is not a part of that question.
      const opened = confirmed && open.length > 0 ? { open } : {}
      if (group === undefined) return options.add({ ...what, column, ...opened })
      return options.addToGroup({ ...what, group, column: withoutPlace(column), ...opened })
    }
    const { field } = change
    if (change.is === 'options') {
      const { names, added, closed, opened } = change
      return options.options({ ...what, field, names, added, closed, opened })
    }
    if (change.is === 'places') {
      const { names, added, removesLast } = change
      return options.places({ ...what, field, names, added, removesLast })
    }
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
      const { group } = change
      if (group !== undefined && !all.some((one) => one.group?.id === group)) {
        isGone()
        return null
      }
      if (group === undefined && !places.some((place) => place.after === after)) {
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
    const now = all.find((one) => fieldOf(one) === change.field)
    if (now === undefined) {
      isGone()
      return null
    }
    if (change.is === 'archive') return change
    if (change.is === 'options') return optioning.now(change)
    if (change.is === 'places') return placing.now(change)
    if (!Object.values(now.label).every((name) => name === change.label)) return change
    // Somebody else has given it that name meanwhile.
    toPage(change, { said: SAME_NAME })
    return null
  }

  const showEffect = (change: Change, effect: Effect, isAgain: boolean): void => {
    const { arranging: held, open: wantedOpen } = seen()
    const outside = change.is === 'add' && isOfNew(effect) ? (effect.outside ?? []) : []
    const { open, lost } = stillOpen(wantedOpen, outside)
    const said: Said | null = held?.isCarried === true ? { is: 'carried' } : optioning.lost(isAgain)
    // Without what cannot be opened any more it is another request.
    if (change.is === 'add' && lost.length > 0) agreed.amend({ ...change, open: rightsIn(open) })
    const again: Said | null = isAgain && said?.is !== 'option_lost' ? { is: 'again' } : said
    turnTo('effect', {
      ...{ effect, open },
      said: lost.length === 0 ? again : { is: 'unopened', roles: lost, isAgain },
      arranging: held && { ...held, isCarried: false },
    })
    // The summary says in how many records it is filled in.
    if (change.is === 'archive') fillPage()
  }

  const agreed = createAgreedChange<Change, Effect, AppliedColumn>({
    ...{ desk, send, finish, read: readFor, show: showEffect },
    now: (wanted) => {
      const { design } = seen()
      const change = design && changeNow(wanted, design)
      const baseVersionId = change && versionOf(change)
      return change === null || baseVersionId === null ? null : { change, baseVersionId }
    },
    refused: (error, change, isAgreed) => {
      refused(error, isAgreed ? SAVING[change.is] : 'asking', change)
    },
    // The column is as it was when it was asked about: what cannot be opened any more the summary says anew.
    isShownAnew: ({ code }, { is }) => is === 'add' && code === 'validation_failed',
    unknown: ({ is }) => {
      const said: Said = { is: 'unknown', by: SAVING[is] }
      set({ work: null, isWaiting: false, isUnsettled: true, said })
    },
  })

  /** What is asked for on the page they are on; what is wrong with it is said there. */
  const described = (): Change | Wrong | OptionSaid | PlaceSaid | null => {
    const { stage, draft, open, column, returning, arranging: held, group: heading } = seen()
    if (stage === 'places') return placing.described()
    if (stage === 'options') return optioning.described()
    if (stage === 'layout' && held !== null) return { is: 'arrange', ...held.draft }
    if (stage === 'form') {
      const [wrong, asks] = [wrongIn(draft), columnOf(draft)]
      if (wrong !== null) return { is: 'wrong', wrong }
      const group = heading?.group?.id
      const where = group === undefined ? {} : { group }
      return asks === null ? null : { is: 'add', column: asks, open: rightsIn(open), ...where }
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
    if (what?.is === 'rename') await agreed.ask(what)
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
    void agreed.ask(change)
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
    if (what.is === 'wrong' || what.is === 'option' || what.is === 'place') {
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
    // Any place of a link opens the page of all of them.
    const isOfPlaces = of.places !== undefined
    const places = isOfPlaces ? EMPTY_PLACES : null
    const part = { column, places, from: place, done: null, isUnsettled: false }
    turnTo(isOfPlaces ? 'places' : 'column', part)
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
    beginInGroup: () => {
      const { stage, work, column } = seen()
      if (stage !== 'column' || work !== null || column?.of.group?.isOpen !== true) return
      turnTo('form', { draft: EMPTY_DRAFT, group: column.of, column: null })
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
      const change = agreed.change()
      if (change?.is !== 'add' || effect === null || !isOfNew(effect)) return
      const open = openedTo(before, effect.outside ?? [], role, may)
      if (open === before) return
      agreed.amend({ ...change, open: rightsIn(open) })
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
      if (
        (stage === 'column' || stage === 'places' || stage === 'effect') &&
        column?.isReading === false
      )
        readColumn()
    },
    remove,
    showLayout: () => {
      const { isUnsettled: wasUnsettled } = seen()
      if (arranging.show() && wasUnsettled) lookAgain()
    },
    arrange: arranging.arrange,
    showOptions: optioning.showOptions,
    writeOptions: optioning.writeOptions,
    writePlaces: placing.writePlaces,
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
      const change = agreed.change()
      if (stage !== 'effect' || work !== null || isShut || change === null) return
      set({ work: SAVING[change.is], said: null })
      void agreed.agree()
    },
    back: () => {
      const { stage, work, isUnsettled, group, draft } = seen()
      const change = agreed.change()
      // It may have been done: another name would be a second change.
      if (work !== null || isUnsettled) return
      if (stage === 'lists') turnTo('form', { picking: null, from: LISTS })
      else if (stage === 'form' && group !== null) {
        const given = options.nameOf(group)
        const unread = { page: null, isReading: false, unread: null }
        const column = { of: group, given, name: given, isTouched: false, ...unread }
        turnTo('column', {
          column,
          group: null,
          draft: { ...EMPTY_DRAFT, after: draft.after },
          open: [],
        })
      } else if (stage === 'options') {
        turnTo('column', { options: null })
        if (desk.isMissed()) void read()
      } else if (stage === 'name') {
        turnTo('archived', { returning: null })
        if (desk.isMissed()) void readArchive()
      } else if (stage === 'effect' && change !== null) toPage(change)
    },
    drop: () => {
      const { work, isUnsettled: wasUnsettled, isShut, archive, design, from } = seen()
      if (work !== null) return
      agreed.forget()
      turnTo('list', {
        ...{ draft: EMPTY_DRAFT, picking: null, open: [] },
        ...{ effect: null, column: null, isUnsettled: false },
        ...{ archive: null, returning: null, arranging: null, options: null },
        ...{ places: null, group: null },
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
