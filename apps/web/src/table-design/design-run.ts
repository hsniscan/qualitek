import type { ApiError, ApiResult } from '../api/contract.ts'
import type { AddedColumn, AppliedColumn, RenamedColumn, TableDesign } from '../api/views-client.ts'
import { askPatiently } from '../modules/patience.ts'
import { askSurely } from '../modules/sure-request.ts'
import { columnOf, EMPTY_DRAFT, placeBeside, wrongIn, wrongName } from './column-draft.ts'
import { createColumnReader } from './column-reading.ts'
import { createDesk, MOST_AGAIN } from './design-desk.ts'
import {
  isOfName,
  type Change,
  type DesignRun,
  type DesignRunOptions,
  type DesignSeen,
  type Said,
  type Work,
} from './design-state.ts'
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
}
const isSame = (one: Change, other: Change): boolean =>
  JSON.stringify(one) === JSON.stringify(other)

const SAME_NAME: Said = { is: 'wrong', wrong: { at: 'label', rule: 'same' } }
/** The page a change is described on. */
const pageOf = ({ is }: Change): 'form' | 'column' => (is === 'add' ? 'form' : 'column')
/** One name for all languages, until it is read. */
const everywhere = (name: string): Label => ({ name })

/** The list as it is once the change is made, until it is read. */
function designAfter(
  design: TableDesign,
  { versionId, field }: AppliedColumn,
  undo: NonNullable<TableDesign['undo']>,
): TableDesign {
  const next = { ...design, baseVersionId: versionId, undo }
  if (undo.is === 'add') return next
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
  let asked: Asked | null = null

  /** To where it was typed. What its page shows may not have been read while something else was on its way. */
  const toPage = (change: Change, part: Partial<DesignSeen> = {}): void => {
    if (seen().stage !== pageOf(change)) turnTo(pageOf(change), { effect: null, ...part })
    else set({ work: null, isWaiting: false, ...part })
    const { column } = seen()
    if (column?.page === null && !column.isReading && column.unread === null) readColumn()
    if (column !== null && desk.isMissed()) void read()
  }

  const refused = (error: ApiError, by: Work, change: Change): void => {
    const said: Said = { is: 'refused', by, error }
    // What is wrong with the name is put right where it was typed.
    if (seen().stage !== 'effect' || error.code === 'column_name_taken') toPage(change, { said })
    else set({ work: null, isWaiting: false, said })
  }

  const finish = (done: AppliedColumn, { change, old }: Pick<Asked, 'change' | 'old'>): void => {
    const { id: patchId, field, at: when } = done
    const { design, added, from } = seen()
    const isAdd = change.is === 'add'
    const label = everywhere(isAdd ? change.column.label : change.label)
    const undo = { patchId, is: change.is, label, was: old, at: when, isUsed: false }
    asked = null
    turnTo('list', {
      ...{ draft: EMPTY_DRAFT, effect: null, column: null, isUnsettled: false },
      done: { was: isAdd ? 'added' : 'renamed', kind: change.is, label, old, field, patchId },
      ...{ added: isAdd ? field : added, from: isAdd ? null : from },
      design: design && designAfter(design, done, undo),
    })
    desk.changed()
    void read()
  }

  const send = (
    { id, baseVersionId, change }: Omit<Asked, 'old'>,
    confirmed: boolean,
  ): Promise<ApiResult<AddedColumn | RenamedColumn>> => {
    const what = { id, baseVersionId, confirmed }
    if (change.is === 'add') return options.add({ ...what, column: change.column })
    const { field, label } = change
    return options.rename({ ...what, field, label })
  }

  /** Whether it can still be asked for, of the table as it was read last; if not, that is said. */
  const isPossible = (change: Change, { places, columns: all }: TableDesign): boolean => {
    if (change.is === 'add') {
      if (places.some(({ after }) => after === change.column.after)) return true
      const draft = { ...seen().draft, after: placeBeside(at, places, columns()) }
      turnTo('form', { effect: null, draft, said: { is: 'moved' } })
      return false
    }
    const now = all.find(({ field }) => field === change.field)
    if (now === undefined) {
      isGone()
      return false
    }
    if (!Object.values(now.label).every((name) => name === change.label)) return true
    // Somebody else has given it that name meanwhile.
    toPage(change, { said: SAME_NAME })
    return false
  }

  /** What it does, of the definition as it is by now. `isAgain`: they were shown another summary before. */
  const ask = async (change: Change, isAgain: boolean): Promise<void> => {
    const id = asked !== null && isSame(asked.change, change) ? asked.id : crypto.randomUUID()
    for (let left = MOST_AGAIN; ; left -= 1) {
      const { design } = seen()
      if (design === null || !isPossible(change, design)) return
      const { baseVersionId } = design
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
          finish(result.data.change, { change, old: asked?.old ?? null })
          return
        }
        const { effect } = result.data
        asked = { ...what, old: isOfName(effect) ? effect.was : null }
        turnTo('effect', { effect, said: isAgain ? { is: 'again' } : null })
        return
      }
      const { error } = result
      if (error.code === 'person_changed') {
        leave()
        return
      }
      const fail = (why: ApiError): void => {
        toPage(change, { said: { is: 'refused', by: 'asking', error: why } })
      }
      if (error.code !== 'definition_changed' || left === 0) {
        fail(error)
        return
      }
      const now = await read()
      if (now === null) return
      if (!now.ok) {
        fail(now.error)
        return
      }
    }
  }

  /** What is asked for on the page they are on; what is wrong with it is said there. */
  const described = (): Change | Said | null => {
    const { stage, draft, column } = seen()
    if (stage === 'form') {
      const [wrong, asks] = [wrongIn(draft), columnOf(draft)]
      if (wrong !== null) return { is: 'wrong', wrong }
      return asks === null ? null : { is: 'add', column: asks }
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
      set({ work: null, isWaiting: false, said: { is: 'refused', by: 'asking', error: now.error } })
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

  const next = (): void => {
    if (seen().work !== null) return
    const what = described()
    if (what === null) return
    if (what === SAME_NAME) {
      set({ work: 'asking', said: null })
      void askAnew()
      return
    }
    if (what.is !== 'add' && what.is !== 'rename') {
      set({ said: what })
      return
    }
    set({ work: 'asking', said: null })
    void ask(what, false)
  }

  const save = async (what: Asked): Promise<void> => {
    const { change } = what
    const by = change.is === 'add' ? 'adding' : 'renaming'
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
      if (outcome.error.code !== 'definition_changed') {
        refused(outcome.error, by, change)
        return
      }
      const now = await read()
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
    show: (place) => {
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
    },
    name: (name) => {
      const { stage, work, column } = seen()
      if (stage !== 'column' || work !== null || column === null) return
      set({ column: { ...column, name, isTouched: true }, said: null })
    },
    readColumn: () => {
      const { stage, column } = seen()
      if (stage === 'column' && column?.isReading === false) readColumn()
    },
    next,
    agree: () => {
      const { stage, work, isShut } = seen()
      if (stage !== 'effect' || work !== null || isShut || asked === null) return
      set({ work: asked.change.is === 'add' ? 'adding' : 'renaming', said: null })
      void save(asked)
    },
    back: () => {
      const { stage, work, isUnsettled } = seen()
      // It may have been done: another name would be a second change.
      if (stage !== 'effect' || work !== null || isUnsettled || asked === null) return
      toPage(asked.change)
    },
    drop: () => {
      const { work, isUnsettled: wasUnsettled, isShut } = seen()
      if (work !== null) return
      asked = null
      turnTo('list', { draft: EMPTY_DRAFT, effect: null, column: null, isUnsettled: false })
      if (isShut) return
      if (wasUnsettled) lookAgain()
      else if (desk.isMissed()) void read()
    },
    undo: takeBack.undo,
    renewed: desk.renewed,
    stop: desk.stop,
  }
}
