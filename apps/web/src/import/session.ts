import { IMPORT_LIMITS } from '@qualitek/engine/records'
import type { ErrorCode } from '../api/contract.ts'
import type {
  ChunkResponse,
  ImportsClient,
  RunRequest,
  UndoCheckResponse,
  UndoResponse,
} from '../api/imports-client.ts'
import type { ImportRunView } from '../api/imports-schema.ts'
import type { Group } from './groups.ts'
import type { HeadingPlace } from './mapping.ts'
import type { CompanySaid, CompanyToOpen } from './company-work.ts'
import type { BeforeView, OpenPart, OpenRowView, OpenSaid } from './open-work.ts'
import { createMappingKeeper } from './mapping-keeper.ts'
import type { ProblemReasons, ReasonTexts } from './problems/problem-file.ts'
import { ReadRefusal, type RefusalCode, type SheetInfo } from './read/contract.ts'
import { comesAgain, repeated, wait as waitFor, type Wait } from './repeat.ts'
import type {
  AlreadyRowView,
  ComparedView,
  LeftCell,
  LinePart,
  LineView,
  MappingView,
  MovedPart,
  QuestionsView,
  RowView,
  TickedPart,
  ToldPart,
  ToldView,
  WorkSetup,
  WrittenView,
} from './sheet-work.ts'
import type { SplitSaid } from './split-work.ts'
import type { AlreadyPart, AlreadySaid } from './already-work.ts'
import type { MovedSaid } from './own-work.ts'
import type { RecordsClient } from '../api/records-client.ts'
import type { FixAnswer } from './fix/contract.ts'
import type { FixesView, FixRowView } from './fix/fix-work.ts'
import type { RedCell } from './text-work.ts'
import { checkUndo, undoRun } from './undo-run.ts'
import type { SecondActions, SecondState } from './then-session.ts'
import { connectWork, type RemoteSecond, type RemoteWork } from './work-port.ts'

// One upload from the choosing of the file to the undoing (decision 0034 §1, §2): what the window shows and does. It
// knows no React and no words: whoever draws it subscribes, reads `state()`, and turns codes into texts. An action that
// does not belong to the phase does nothing.

export type Phase =
  | 'choose'
  | 'reading'
  /** Several sheets: the person chooses one (`chooseSheet`). */
  | 'sheets'
  /** `reason`: why the file is not read. Another one may be chosen. */
  | 'refused'
  | 'mapping'
  | 'questions'
  /** Values that stand in a wrong column: which of them are moved (`continueFixes`). */
  | 'fixes'
  | 'comparing'
  /** The file names what the program does not have: which of it is opened (`continueOpens`). */
  | 'opens'
  | 'compared'
  | 'writing'
  /** Left half done: `resume`, `leave` or `undo`. */
  | 'interrupted'
  /** It cannot go on, `reason` says why: `leave` or `undo`; the rest is another upload. */
  | 'stopped'
  /** The person left it so. */
  | 'left'
  | 'done'
  | 'undoing'
  | 'undone'

export type Reason =
  | ErrorCode
  | RefusalCode
  /** The file is not the one the upload was begun with. */
  | 'other_file'
  /** This program made it for another table. */
  | 'other_table'
  | 'paused'
  /** A record in it is closed to the person: none of it was undone. */
  | 'undo_refused'

export interface ImportState {
  readonly phase: Phase
  /** Of `refused`, `interrupted` and `stopped`; elsewhere what went wrong on the way here. */
  readonly reason: Reason | null
  readonly fileName: string | null
  readonly sheets: readonly SheetInfo[]
  readonly sheet: number | null
  readonly mapping: MappingView | null
  /** The mapping could not be kept for the next upload. This one goes on. */
  readonly isMappingLost: boolean
  readonly questions: QuestionsView | null
  /** Values that stand in a wrong column; null: none is known. */
  readonly fixes: FixesView | null
  /** What the file names and the program does not have; null: nothing that can be opened from here. */
  readonly opens: BeforeView | null
  readonly compared: ComparedView | null
  readonly written: WrittenView | null
  /** Rows read, compared or written, or parts undone; `total` null: not known yet. */
  readonly progress: { readonly done: number; readonly total: number | null } | null
  readonly run: ImportRunView | null
  /** Companies are being opened: the page stays, and takes no answer. */
  readonly isOpening: boolean
  /** One was opened and no row is written yet: who leaves the page now leaves it behind. */
  readonly isCompanyLeft: boolean
  readonly undo: {
    readonly changedSince: number
    /** Of both uploads: what waits for a yes and is taken back, and what has one and stays. */
    readonly proposals: NonNullable<UndoCheckResponse['proposals']>
    readonly skipped: UndoResponse['skipped']
    readonly partiesLeft: number
  } | null
  /** Records that are written second, each linked to that of its row (then-session.ts); null: there are none. */
  readonly then: SecondState | null
}

export interface SessionOptions {
  readonly client: ImportsClient
  /** Which record a text of the file names. */
  readonly resolve: RecordsClient['resolve']
  /** What the marks of a file say that was taken out of the table. */
  readonly openMarks: RecordsClient['exportOpen']
  /** Of which companies everybody sees what is theirs. */
  readonly options: RecordsClient['options']
  readonly projectId: string
  readonly person: string
  readonly setup: WorkSetup
  /** An upload that was left half done: the same file goes on with it. */
  readonly resume?: ImportRunView | undefined
  readonly connect?: () => RemoteWork
  readonly wait?: Wait
  readonly newId?: () => string
}

const FIRST: ImportState = {
  ...{ phase: 'choose', reason: null, fileName: null, sheets: [], sheet: null },
  ...{ mapping: null, isMappingLost: false, questions: null, fixes: null, opens: null },
  ...{ compared: null, written: null },
  ...{ progress: null, run: null, undo: null, isOpening: false, isCompanyLeft: false },
  then: null,
}

/** Companies one request asks about. */
const OWNERS_AT_ONCE = 50

/** As the server takes it. */
function nameOf(name: string): string {
  const clean = name.replace(/\p{Cc}/gu, '').toWellFormed()
  return Array.from(clean).slice(0, IMPORT_LIMITS.fileNameLength).join('') || '.xlsx'
}

/** The actions; each is ignored outside its phases and while another one is under way. */
export interface ImportSession {
  readonly state: () => ImportState
  /** Told after every change; returns what ends it. */
  readonly subscribe: (listener: () => void) => () => void
  chooseFile(file: File): Promise<void>
  chooseSheet(sheet: number): Promise<void>
  setHeading(place: HeadingPlace): Promise<void>
  /** `path` null: the column goes nowhere, and the person said so. */
  setColumn(at: number, path: string | null): Promise<void>
  setPartMissing(path: string, isMissing: boolean): Promise<void>
  /** Whose the rows are that do not say it (`mapping.owner`); null: it is taken back. */
  setOwner(company: { readonly id: string; readonly name: string } | null): Promise<void>
  /** Several mappings have these headings: one of them, or null for none. */
  useMapping(id: string | null): Promise<void>
  /** From the mapping to the questions; with none, `isReady` is true at once. What is proposed comes before them. */
  toQuestions(): Promise<void>
  answer(question: number, choice: string): Promise<void>
  /** Which option a text of the file means; `to` null: it stays as it is, and red. */
  saySpelling(id: string, to: string | null): Promise<void>
  /** Going on is the answer to what is only suggested. */
  acceptMarked(): Promise<void>
  compare(): Promise<void>
  /** Whether the values of a proposal are moved; nothing is before `continueFixes`. */
  sayFix(answer: FixAnswer): Promise<void>
  fixRows(id: string, from: number, count: number): Promise<readonly FixRowView[]>
  /** With what is ticked, to the questions that are left or to the comparison. */
  continueFixes(): Promise<void>
  backToFixes(): Promise<void>
  /** From the proposals to the columns. */
  backToColumns(): Promise<void>
  sayOpen(id: string, said: OpenSaid): Promise<void>
  /** What a cell that names several records says; the page stays. */
  saySplit(id: string, said: SplitSaid): Promise<void>
  /** Of a company the project does not have; null: it is not opened. */
  sayCompany(id: string, said: CompanySaid | null): Promise<void>
  chooseOpenCompany(id: string, company: string): Promise<void>
  tickOpens(path: string, isTicked: boolean): Promise<void>
  /** One value for a field all that are opened of the type need; '': it is taken back. */
  fillOpens(type: string, field: string, text: string): Promise<void>
  openRows(
    path: string,
    part: OpenPart,
    from: number,
    count: number,
  ): Promise<readonly OpenRowView[]>
  /** To the comparison with what is opened; nothing while `opens.isReady` is false, and then it says so. */
  continueOpens(): Promise<{ readonly isOpen: boolean }>
  /** From the comparison to what is opened. */
  backToOpens(): Promise<void>
  /** One value for a field that new rows need and have empty. False: the field does not take it. */
  fillRequired(path: string, text: string): Promise<boolean>
  /** Which of several records a text of the file means: `key` of the question (`ManyAsked`). */
  choose(key: string, id: string): Promise<void>
  tick(part: TickedPart, isTicked: boolean): Promise<void>
  /** That everybody will see what `compared.sharing` counts; `write` does nothing before. */
  agreeSharing(isYes: boolean): Promise<void>
  /** Which record a row is that may be there already; the comparison stays, and the row is asked about beside it. */
  sayAlready(index: number, said: AlreadySaid): Promise<void>
  /** Of all that are asked about together (`already.together`). */
  sayAllAlready(isYes: boolean): Promise<void>
  alreadyRows(part: AlreadyPart, from: number, count: number): Promise<readonly AlreadyRowView[]>
  /** Whether new rows are put on records that only have the number of a stand-in (`bound`). */
  sayBound(isYes: boolean): Promise<void>
  /** Of a file that came back: what rows with another number are, and whether a column is right (own-work.ts). */
  sayMoved(part: MovedPart, said: MovedSaid): Promise<void>
  sayMixed(path: string, isRight: boolean): Promise<void>
  /** Windows of the lists: only what is drawn is asked for. */
  list(group: Group, from: number, count: number): Promise<readonly RowView[]>
  lines(part: LinePart, from: number, count: number): Promise<readonly LineView[]>
  leftCells(from: number, count: number): Promise<readonly LeftCell[]>
  /** Cells that are written as the text they are, and stay red. */
  redCells(from: number, count: number): Promise<readonly RedCell[]>
  /** Values that stay as they are in the program, and those that wait for a yes already. */
  told(part: ToldPart, from: number, count: number): Promise<readonly ToldView[]>
  /** Of the rows something of is not written; and these rows as a file, with the words the page has for them. */
  problemReasons(): Promise<ProblemReasons>
  /** `ofSecond`: the words of the reasons of `then`; a row stands once, with both. */
  problemFile(texts: ReasonTexts, ofSecond?: ReasonTexts): Promise<Blob>
  /** Of the records that are written second (`then`). */
  readonly second: SecondActions
  /** What is ticked: the records of the table first, then those that are linked to them, each in an upload of its own. */
  write(): Promise<void>
  /** Ends the reading, the comparison, or the writing after the part that is under way. */
  cancel(): void
  resume(): Promise<void>
  leave(): Promise<void>
  /** Before `undo`, which does nothing without it. Writes nothing. */
  askUndo(): Promise<void>
  undo(): Promise<void>
  /** Ends the Worker with the rows; what is written stays, and an upload under way is left half done. */
  close(): void
}

export function createImportSession({
  client,
  resolve,
  openMarks,
  options,
  projectId,
  person,
  setup,
  resume: before,
  connect = () => connectWork(),
  wait = waitFor,
  newId = () => crypto.randomUUID(),
}: SessionOptions): ImportSession {
  const { then } = setup
  const begin = (run: ImportRunView | null): ImportState => ({
    ...{ ...FIRST, run },
    then:
      then === undefined
        ? null
        : {
            ...{ label: then.label, canCreate: then.canCreate, closed: then.closed },
            ...{ mapping: null, questions: null, compared: null, written: null, run: null },
          },
  })
  let state = begin(before ?? null)
  let work: RemoteWork | null = null
  let hash = ''
  let isBusy = false
  let current: Promise<void> = Promise.resolve()
  /** Kept from one attempt to the next: an opening whose answer was lost is not left behind as a second upload. */
  let runId = newId()
  /** Of a file that was taken out of this table: what its uploads are known by. */
  let fileSource: string | null = null
  /** The rows, or some of them, are on their way: whatever fails now leaves an upload that is half done. */
  let hasWritten = false
  /** Which upload is written, or was last. The first one has ended before the second is opened. */
  let stage: 'first' | 'second' = 'first'
  let secondRunId = newId()
  let secondMappingId: { readonly id: string | null } | null = null
  /** The second records have to be compared from the first row: those of the table were. */
  let isSecondOutdated = true
  /**
   * Opened before anything is written, as a company is opened under it. Until then the person may leave it all: the
   * upload is undone, and with that the company is closed.
   */
  let ahead: ImportRunView | null = null
  /** The window was closed while companies were being opened: it is undone once the request has its answer. */
  let isLeft = false
  const hasLeft = (): boolean => isLeft
  const undoAhead = (): void => {
    if (state.isOpening) {
      isLeft = true
      return
    }
    const run = ahead
    ahead = null
    if (state.isCompanyLeft) set({ isCompanyLeft: false })
    if (run === null || hasWritten) return
    runId = newId()
    mappingId = null
    // Nobody waits for it. An upload without a part is on no page: what does not come through stays as it is.
    void undoRun({ client, projectId, person, wait }, run).catch(() => undefined)
  }
  /** The part whose answer has not come yet. */
  let sent: { readonly part: number; readonly text: string } | null = null
  let stop = new AbortController()
  /** Of `runId`: the same opening says the same. */
  let mappingId: { readonly id: string | null } | null = null
  const keeper = createMappingKeeper({
    ...{ client, projectId, person, type: setup.table.recordType, newId },
    onTold: (isMappingLost) => {
      if (state.isMappingLost !== isMappingLost) set({ isMappingLost })
    },
  })
  const secondKeeper =
    then === undefined
      ? null
      : createMappingKeeper({
          ...{ client, projectId, person, type: then.type, newId },
          onTold: (isLost) => {
            if (isLost && !state.isMappingLost) set({ isMappingLost: true })
          },
        })
  const keptFile = (): { readonly name: string; readonly sheetName: string | null } => {
    const { sheets, sheet, fileName } = state
    const sheetName = sheet === null ? null : (sheets[sheet]?.name ?? null)
    return { name: fileName ?? '.xlsx', sheetName }
  }
  const keepMapping = (): Promise<string | null> => keeper.keep(held(), keptFile())
  const keepSecond = (): Promise<string | null> => {
    const work = second()
    return work === null || secondKeeper === null
      ? Promise.resolve(null)
      : secondKeeper.keep(work, keptFile())
  }
  const listeners = new Set<() => void>()

  const set = (change: Partial<ImportState>): void => {
    state = { ...state, ...change }
    for (const listener of [...listeners]) listener()
  }
  const now = (): ImportState => state
  const held = (): RemoteWork => {
    if (work === null) throw new Error('no file is open')
    return work
  }
  const setThen = (change: Partial<SecondState>): void => {
    if (state.then !== null) set({ then: { ...state.then, ...change } })
  }
  /** Null: the file has none of them, and nothing is asked or written. */
  const second = (): RemoteSecond | null =>
    state.then?.mapping?.status === 'ready' ? held().second : null
  const isSecondOpen = (): boolean => state.then?.mapping?.status === 'open'
  const readSecond = async (): Promise<void> => {
    if (then !== undefined) setThen({ mapping: await held().secondMapping() })
  }
  /** The questions of both, as they are now. */
  const askSecond = async (): Promise<QuestionsView | null> => {
    const questions = (await second()?.questions()) ?? null
    setThen({ questions })
    return questions
  }

  /** One action at a time, and only where it belongs. What the Worker cannot do ends the file, not the page. */
  function act(phases: readonly Phase[], run: () => Promise<void>): Promise<void> {
    if (isBusy || !phases.includes(state.phase)) return Promise.resolve()
    isBusy = true
    current = acting(run)
    return current
  }
  /** Behind what is under way: for answers that follow each other faster than the server. */
  async function actNext(phases: readonly Phase[], run: () => Promise<void>): Promise<void> {
    while (isBusy) await current
    await act(phases, run)
  }
  async function acting(run: () => Promise<void>): Promise<void> {
    stop = new AbortController()
    try {
      await run()
    } catch (error) {
      // Closed under its hands: `close` and `chooseFile` have said what comes then.
      if (error instanceof DOMException && error.name === 'AbortError') return
      const reason = error instanceof ReadRefusal ? error.code : 'reader_failed'
      set({ phase: hasWritten ? 'interrupted' : 'refused', reason, progress: null })
      if (!hasWritten) {
        undoAhead()
        work?.close()
      }
    } finally {
      isBusy = false
    }
  }

  // --------------------------------------------------------------------------- the file
  const openSheet = async (sheet: number): Promise<void> => {
    undoAhead()
    set({ phase: 'reading', reason: null, sheet, progress: { done: 0, total: null } })
    const saved = keeper.load()
    const savedSecond = secondKeeper?.load()
    const read = await held().readSheet(sheet, (done) => {
      if (state.phase === 'reading') set({ progress: { done, total: null } })
    })
    if (read.isTooLong) throw new ReadRefusal('too_many_rows')
    if (read.madeFor === 'table') {
      held().close()
      set({ phase: 'refused', reason: 'other_table', progress: null })
      return
    }
    if (!(await openMarked(read.dataRows))) return
    const mapping = await held().recognise(await saved)
    if (savedSecond !== undefined) await held().recogniseSecond(await savedSecond)
    await mapped(mapping)
  }
  /** Which rows of a file that was taken out of the table were touched. False: it is not known, and why is said. */
  const openMarked = async (total: number): Promise<boolean> => {
    fileSource = null
    for (;;) {
      const next = await held().nextMarks()
      if (next === null) return true
      const { signal } = stop
      const answer = await repeated(
        () => openMarks(projectId, setup.table.recordType, next, signal),
        wait,
        signal,
      )
      if (signal.aborted || !answer.ok) {
        held().close()
        const reason = signal.aborted || answer.ok ? null : answer.error.code
        set({ phase: reason === null ? 'choose' : 'refused', reason, progress: null })
        return false
      }
      fileSource = answer.data.source
      const done = await held().marksTold(answer.data)
      set({ progress: { done, total } })
    }
  }
  /** Nothing of the columns is asked where the file is known: then the next page is the next that asks something. */
  const mapped = async (mapping: MappingView): Promise<void> => {
    set({ fixes: null })
    await readSecond()
    setThen({ questions: null, compared: null })
    // What is said of the second records is seen, where the columns are not known as a whole.
    const known = state.then?.mapping
    const isSecondNew =
      known != null && known.status !== 'none' && known.columns.some((one) => one.isNew)
    // That it is from another project is said before anything is read from it.
    const isFromElsewhere = mapping.madeFor !== null
    const goesOn =
      !isFromElsewhere && mapping.known?.goesOn === true && !isSecondOpen() && !isSecondNew
    if (goesOn) {
      set({ mapping, questions: null, compared: null, reason: null })
      if (!(await fixesFirst())) return
    }
    const questions = goesOn ? await held().questions() : null
    const ofSecond = goesOn ? await askSecond() : null
    const phase = questions === null ? 'mapping' : 'questions'
    const next = { mapping, questions, compared: null, reason: null, progress: null }
    const hasNothing = questions !== null && asksNothing(questions) && asksNothing(ofSecond)
    // The page of the questions is not shown for a moment when there are none.
    set(hasNothing ? next : { ...next, phase })
    if (hasNothing) await compareAll()
  }
  const asksNothing = (asked: QuestionsView | null): boolean =>
    asked === null || (asked.isReady && asked.spellings.misfits.length === 0)
  const chooseFile = (file: File): Promise<void> =>
    act(['choose', 'refused', 'sheets', 'mapping', 'questions', 'compared'], async () => {
      undoAhead()
      work?.close()
      work = connect()
      const run = before ?? null
      stage = 'first'
      hasWritten = false
      set({ ...begin(run), phase: 'reading', fileName: nameOf(file.name) })
      const opened = await work.openFile(file, { ...setup, projectId })
      hash = opened.hash
      runId = newId()
      mappingId = null
      secondRunId = newId()
      secondMappingId = null
      if (before !== undefined && before.fileHash !== hash) {
        work.close()
        set({ phase: 'refused', reason: 'other_file' })
        return
      }
      set({ sheets: opened.sheets })
      const shown = opened.sheets.flatMap(({ hidden }, at) => (hidden ? [] : [at]))
      const [only] = shown
      if (only !== undefined && shown.length === 1) await openSheet(only)
      else set({ phase: 'sheets' })
    })

  // --------------------------------------------------------------------------- mapping and questions
  /** Anything said about the columns takes the questions and the comparison back. */
  const remap = (change: (work: RemoteWork) => Promise<MappingView>): Promise<void> =>
    act(['mapping', 'questions', 'compared'], async () => {
      const mapping = await change(held())
      const nothing = { questions: null, fixes: null, compared: null }
      set({ ...{ phase: 'mapping', reason: null, mapping }, ...nothing })
      await readSecond()
      setThen({ questions: null, compared: null })
    })

  // --------------------------------------------------------------------------- values that stand in a wrong column
  /** False: the person is asked about them first, or it ended before they were known, and why is said. */
  async function fixesFirst(): Promise<boolean> {
    const back = state.questions === null ? 'mapping' : 'questions'
    for (;;) {
      const next = await held().nextFixTexts()
      if (next === null) break
      const total = state.mapping?.dataRows ?? null
      if (state.phase !== 'comparing') set({ phase: 'comparing', progress: { done: 0, total } })
      const { path, texts } = next
      const asked = { field: path, person, resolve: texts.map((text) => ({ text })) }
      const answer = await repeated(
        () => resolve(projectId, setup.table.recordType, asked),
        wait,
        stop.signal,
      )
      const code = answer.ok ? null : answer.error.code
      // A link that is closed to the person says nothing; whatever else goes wrong would hide what is proposed.
      const isClosed = code === 'forbidden' || code === 'not_found' || code === 'invalid_request'
      if (stop.signal.aborted || (code !== null && !isClosed)) {
        const reason = stop.signal.aborted ? null : code
        set({ phase: back, compared: null, progress: null, reason })
        return false
      }
      await held().fixTextsTold(path, texts, answer.ok ? answer.data.resolved : null)
    }
    const fixes = await held().findFixes()
    const hasAny = fixes.proposals.length + fixes.wrong.length > 0
    set({ fixes: hasAny ? fixes : null })
    if (fixes.isSeen) return true
    set({ phase: 'fixes', reason: null, compared: null, progress: null })
    return false
  }
  const sayFix = (answer: FixAnswer): Promise<void> =>
    actNext(['fixes'], async () => {
      set({ fixes: await held().sayFix(answer) })
    })
  const continueFixes = (): Promise<void> =>
    act(['fixes'], async () => {
      set({ fixes: await held().goOnFromFixes(), reason: null })
      const questions = await held().questions()
      const ofSecond = await askSecond()
      set({ questions })
      if (asksNothing(questions) && asksNothing(ofSecond)) await compareAll()
      else set({ phase: 'questions' })
    })
  const backToFixes = (): Promise<void> =>
    act(['opens', 'compared'], () => {
      if (state.fixes !== null) set({ phase: 'fixes', reason: null, compared: null })
      return Promise.resolve()
    })
  const backToColumns = (): Promise<void> =>
    act(['fixes'], () => {
      set({ phase: 'mapping', reason: null, questions: null })
      return Promise.resolve()
    })
  const ask = (change: (work: RemoteWork) => Promise<QuestionsView>): Promise<void> =>
    act(['mapping', 'questions', 'opens', 'compared'], async () => {
      if (state.mapping?.isReady !== true || isSecondOpen()) return
      const questions = await change(held())
      await askSecond()
      set({ phase: 'questions', reason: null, questions, compared: null })
    })

  // --------------------------------------------------------------------------- the comparison
  const notCompared = (reason: Reason | null): void => {
    const phase = hasWritten ? 'interrupted' : 'questions'
    isSecondOutdated = true
    setThen({ compared: null })
    set({
      phase,
      reason: hasWritten ? (reason ?? 'paused') : reason,
      progress: null,
      compared: null,
    })
  }
  /** Rows that have no answer yet. False: it ended before all had one, and why is said. */
  function compareRows(total: number, isBeside = false): Promise<boolean> {
    // An upload that has ended has nothing to go on with.
    const ofRun = stage === 'first' ? (state.run?.id ?? null) : null
    return compareOf(held(), setup.table.recordType, ofRun, total, isBeside)
  }
  async function compareOf(
    rows: RemoteSecond,
    type: string,
    ofRun: string | null,
    total: number,
    isBeside: boolean,
  ): Promise<boolean> {
    if (!isBeside) set({ phase: 'comparing', progress: { done: 0, total } })
    let most: number = IMPORT_LIMITS.chunk.records
    let done = 0
    for (;;) {
      const next = await rows.nextCompare(ofRun, most)
      if (next === null) break
      const { signal } = stop
      const answer = await repeated(
        () => client.compare(projectId, type, next.text, signal),
        wait,
        signal,
      )
      if (signal.aborted) {
        notCompared(null)
        return false
      }
      if (!answer.ok) {
        if (answer.error.code === 'payload_too_large' && next.rows > 1) {
          most = Math.ceil(next.rows / 2)
          continue
        }
        // Nothing of the comparison is written: it may be begun again.
        notCompared(answer.error.code)
        return false
      }
      await rows.compared(answer.data.rows)
      done += next.rows
      // A row whose question was answered before is asked about once more.
      if (!isBeside) set({ progress: { done, total: Math.max(done, total) } })
    }
    return true
  }
  /** After every comparison of the first records: those that are linked to them. False: as `compareRows`. */
  async function compareSecond(isBeside: boolean): Promise<boolean> {
    const rows = second()
    if (rows === null || then === undefined) return true
    const isWhole = isSecondOutdated
    const { rows: total } = isWhole
      ? await rows.startCompare(before !== undefined)
      : await rows.followHosts()
    isSecondOutdated = true
    return compareSecondRows(rows, then.type, total, isBeside)
  }
  async function compareSecondRows(
    rows: RemoteSecond,
    type: string,
    total: number,
    isBeside: boolean,
  ): Promise<boolean> {
    const ofRun = state.then?.run?.id ?? null
    if (total > 0 && !(await compareOf(rows, type, ofRun, total, isBeside))) return false
    setThen({ compared: await rows.settle() })
    isSecondOutdated = false
    return true
  }
  /** Something else is ticked: no request goes for it, and other second records wait. */
  const lookAtSecond = async (compared: ComparedView): Promise<void> => {
    const view = await second()?.view()
    if (view !== undefined) setThen({ compared: view })
    set({ compared })
  }
  /** Asks what is to be known of everything that is not in the program. False: as `compareRows`. */
  async function askOpens(): Promise<boolean> {
    let most: number = IMPORT_LIMITS.chunk.values
    for (;;) {
      const next = await held().nextOpens(most)
      if (next === null) return true
      const { signal } = stop
      const answer = await repeated(
        () => client.opens(projectId, setup.table.recordType, next.text, signal),
        wait,
        signal,
      )
      if (signal.aborted) {
        notCompared(null)
        return false
      }
      if (answer.ok) await held().opensTold(answer.data)
      else if (answer.error.code === 'payload_too_large' && next.rows > 1)
        most = Math.ceil(next.rows / 2)
      else {
        notCompared(answer.error.code)
        return false
      }
    }
  }
  /** Null: as `compareRows` false. `isChanged`: what was answered in an earlier upload is not asked again. */
  async function askCompanies(): Promise<{
    readonly isNews: boolean
    readonly isAsked: boolean
    readonly isChanged: boolean
  } | null> {
    const found = await held().findCompanies()
    if (!found.needsList) return { ...found, isChanged: false }
    const answer = await repeated(() => client.companies(projectId), wait, stop.signal)
    if (stop.signal.aborted) {
      notCompared(null)
      return null
    }
    const { code } = answer.ok ? { code: null } : answer.error
    if (code !== null && code !== 'forbidden' && code !== 'not_found') {
      notCompared(code)
      return null
    }
    const isChanged = await held().companiesTold(answer.ok ? answer.data.parties : null)
    return { ...(await held().findCompanies()), isChanged }
  }
  const isEmpty = ({ types, companies, splits }: BeforeView): boolean =>
    types.length + companies.count + splits.length === 0
  /** Null: it is not known who would see the records, and why is said. */
  async function settled(): Promise<ComparedView | null> {
    const asked = await held().ownersToAsk()
    for (let at = 0; asked !== null && at < asked.ids.length; at += OWNERS_AT_ONCE) {
      const ids = asked.ids.slice(at, at + OWNERS_AT_ONCE)
      const ofThem = { field: asked.field, for: 'write', ids } as const
      const answer = await repeated(
        () => options(projectId, setup.table.recordType, ofThem),
        wait,
        stop.signal,
      )
      if (stop.signal.aborted || !answer.ok) {
        notCompared(stop.signal.aborted || answer.ok ? null : answer.error.code)
        return null
      }
      const shared = answer.data.options.flatMap(({ id, shares }) => (shares === true ? [id] : []))
      await held().ownersTold(ids, shared)
    }
    return held().settle()
  }
  /** The person has gone on from what is not in the program: without that nothing of it is opened. */
  let isAgreed = false
  /** To the end, or to what the person is asked before: with what they open, more may turn out not to be there. */
  async function compareRest(total: number, isBeside = false): Promise<void> {
    let rows = total
    do {
      if (rows > 0 && !(await compareRows(rows, isBeside))) return
      const splits = await held().findSplits()
      rows = splits.rows
      if (rows > 0) continue
      const companies = await askCompanies()
      if (companies === null) return
      if (companies.isChanged) {
        rows = (await held().startCompare(before !== undefined)).rows
        continue
      }
      const { isNews } = await held().findOpens()
      if (isNews && !(await askOpens())) return
      const asked = await held().openView()
      const isAsked = asked.types.length > 0 || companies.isAsked
      const isNew = isNews || splits.isNews || companies.isNews
      // Something was said on the page: it goes on only when the person does.
      if (isBeside || isNew || (isAsked && !(isAgreed && asked.isReady))) {
        isAgreed = false
        set({ phase: 'opens', opens: asked, compared: null, progress: null })
        return
      }
      rows = (await held().applyOpens()).rows
    } while (rows > 0)
    const opens = await held().openView()
    const compared = await settled()
    if (compared === null || !(await compareSecond(isBeside))) return
    set({
      ...{ phase: 'compared', compared, progress: null },
      opens: isEmpty(opens) ? null : opens,
    })
  }
  /** What was said of them has changed since the rows were compared as a whole. */
  let isOutdated = false
  const compareAll = async (reason: Reason | null = null): Promise<void> => {
    isOutdated = false
    isSecondOutdated = true
    set({ reason })
    // Not waited for, and nothing hangs on it.
    if (!hasWritten) void keepMapping()
    if (!hasWritten) void keepSecond()
    if (stage === 'second') await held().endWriting()
    const { rows } = await held().startCompare(before !== undefined)
    await compareRest(rows)
  }
  const compare = (): Promise<void> =>
    act(['questions', 'compared'], async () => {
      if (state.questions?.isReady !== true || state.then?.questions?.isReady === false) return
      // What was answered since may say more of the cells, or other things.
      if (!(await fixesFirst())) return
      const questions = await held().questions()
      const ofSecond = await askSecond()
      set({ questions })
      if (questions.isReady && ofSecond?.isReady !== false) await compareAll()
      else set({ phase: 'questions', progress: null })
    })

  // --------------------------------------------------------------------------- what is not in the program
  /** Not one at a time: what is typed is never dropped, and the Worker answers in their order. */
  const sayOfOpens = async (change: (work: RemoteWork) => Promise<BeforeView>): Promise<void> => {
    if (state.phase !== 'opens' || state.isOpening) return
    try {
      const opens = await change(held())
      if (now().phase === 'opens') set({ opens })
    } catch {
      // The file was closed under it.
    }
  }
  /** One after the other, under an upload that has no part yet. False: one was refused, and why is said. */
  async function openCompanies(all: readonly CompanyToOpen[]): Promise<boolean> {
    set({ isOpening: true })
    try {
      return await openEach(all)
    } finally {
      set({ isOpening: false })
      if (hasLeft()) undoAhead()
    }
  }
  async function openEach(all: readonly CompanyToOpen[]): Promise<boolean> {
    if (state.run === null && ahead === null) {
      const begun = await beginRun()
      if (typeof begun === 'string') {
        set({ reason: begun })
        return false
      }
      ahead = begun
    }
    const run = state.run ?? ahead
    if (run === null || hasLeft()) return false
    let isOpened = true
    for (const one of all) {
      const asked = { person, ...one }
      const answer = await repeated(() => client.openCompany(projectId, run.id, asked), wait)
      if (hasLeft()) return false
      if (answer.ok && ahead !== null) set({ isCompanyLeft: true })
      if (answer.ok) await held().companyOpened(one.id, answer.data.id)
      else {
        const { code } = answer.error
        await held().companyRefused(one.id, code)
        // Somebody else has opened it meanwhile: the rows find it by its name.
        if (code === 'party_name_taken') continue
        isOpened = false
        set({ reason: code })
        break
      }
    }
    if (!isOpened) set({ opens: await held().openView() })
    return isOpened
  }
  const saySplit = (id: string, said: SplitSaid): Promise<void> =>
    actNext(['opens'], async () => {
      const { rows } = await held().saySplit(id, said)
      if (rows === 0) set({ opens: await held().openView() })
      else await compareRest(rows, true)
    })
  const continueOpens = async (): Promise<{ readonly isOpen: boolean }> => {
    let isOpen = false
    await act(['opens'], async () => {
      const opens = await held().openView()
      set({ opens, reason: null })
      isOpen = !opens.isReady
      if (isOpen) return
      const { open, isChanged } = await held().goOnFromOpens()
      if (open.length > 0 && !(await openCompanies(open))) return
      isAgreed = true
      if (isOutdated || isChanged || open.length > 0) await compareAll()
      else await compareRest(0)
    })
    return { isOpen }
  }
  const backToOpens = (): Promise<void> =>
    act(['compared'], async () => {
      if (state.opens === null) return
      isOutdated = true
      isAgreed = false
      set({ phase: 'opens', reason: null, opens: await held().openView(), compared: null })
    })

  // --------------------------------------------------------------------------- the writing
  const ended = (code: ErrorCode): void => {
    const phase = comesAgain(code) || code === 'internal_error' ? 'interrupted' : 'stopped'
    set({ phase, reason: code, progress: null })
  }
  /** The upload as the server has it; null: it was not opened, and the reason is said. */
  async function opened(): Promise<ImportRunView | null> {
    if (state.run !== null) return state.run
    // Kept once more: something may have been chosen after the comparison.
    if (ahead !== null) void keepMapping()
    const run = ahead ?? (await beginRun())
    // No upload and no row: the comparison still stands.
    if (typeof run === 'string') set({ phase: 'compared', reason: run, progress: null })
    else set({ run })
    return typeof run === 'string' ? null : run
  }
  /** Why it was not opened, or the upload. */
  async function beginRun(): Promise<ImportRunView | ErrorCode> {
    // With what was chosen after the comparison.
    mappingId ??= { id: await keepMapping() }
    const of = {
      ...{ type: setup.table.recordType, importId: setup.entry.id },
      ...(fileSource === null ? {} : { fileSource }),
    }
    const begun = await beginAs(of, { runId, mappingId })
    ;({ runId, mappingId } = begun)
    return begun.run
  }
  async function beginSecond(): Promise<ImportRunView | ErrorCode> {
    if (then === undefined) return 'not_found'
    secondMappingId ??= { id: await keepSecond() }
    const of = { type: then.type, importId: then.entry.id }
    const begun = await beginAs(of, { runId: secondRunId, mappingId: secondMappingId })
    ;({ runId: secondRunId, mappingId: secondMappingId } = begun)
    return begun.run
  }
  interface Opening {
    readonly runId: string
    readonly mappingId: { readonly id: string | null }
  }
  async function beginAs(
    whose: Pick<RunRequest, 'type' | 'importId' | 'fileSource'>,
    first: Opening,
  ): Promise<Opening & { readonly run: ImportRunView | ErrorCode }> {
    let { runId, mappingId } = first
    const of = {
      ...{ person, ...whose },
      ...{ fileName: state.fileName ?? '.xlsx', fileHash: hash },
      fileRows: state.mapping?.dataRows ?? 0,
    }
    const open = (): ReturnType<ImportsClient['openRun']> => {
      const asked = { ...of, mappingId: mappingId.id }
      return repeated(() => client.openRun(projectId, runId, asked), wait)
    }
    let answer = await open()
    if (!answer.ok && answer.error.code === 'validation_failed' && mappingId.id !== null) {
      // The mapping is not this person's any more: the upload is opened without its name.
      mappingId = { id: null }
      answer = await open()
    }
    if (!answer.ok && answer.error.code === 'run_taken') {
      runId = newId()
      answer = await open()
    }
    return { runId, mappingId, run: answer.ok ? answer.data : answer.error.code }
  }
  const runNow = (): ImportRunView | null =>
    stage === 'first' ? state.run : (state.then?.run ?? null)
  const runTold = (run: ImportRunView, written?: WrittenView | null): void => {
    const told = written === undefined ? { run } : { run, written }
    if (stage === 'first') set(told)
    else setThen(told)
  }
  /** The answer to the last part was lost: the same bytes bring it once more, with the rows that were not taken. */
  async function readEnd(run: ImportRunView): Promise<void> {
    const last = sent
    let isKnown = false
    if (last !== null && last.part === run.lastPart) {
      const send = (): ReturnType<ImportsClient['writeChunk']> =>
        client.writeChunk(projectId, run.id, last.part, last.text)
      const answer = await repeated(send, wait)
      if (answer.ok) await partWritten(answer.data)
      else if (comesAgain(answer.error.code) || answer.error.code === 'internal_error') {
        ended(answer.error.code)
        return
      } else runTold(run, null)
      isKnown = answer.ok
    }
    sent = null
    if (stage === 'second' || second() === null) {
      set({ phase: 'done', reason: null, progress: null })
      return
    }
    if (isKnown) {
      await writeSecond(0)
      return
    }
    // Nobody knows which of the records are there: they are looked for before anything is linked to them.
    stage = 'second'
    await compareAll()
  }
  async function partWritten(answer: ChunkResponse): Promise<void> {
    sent = null
    const work = stage === 'first' ? held() : held().second
    runTold(answer.run, await work.chunkWritten(answer))
    if (stage === 'first') set({ isCompanyLeft: false })
    // A text that was not written after all is in another list by now, or in none with its row.
    if (answer.kept.length + answer.refused.length + (answer.left?.length ?? 0) === 0) return
    if (stage === 'first') await lookAtSecond(await held().view())
    else setThen({ compared: await work.view() })
  }
  async function readAgain(reason: Reason | null): Promise<void> {
    const id = runNow()?.id
    if (id === undefined) {
      // The first upload is done, and the second one was not opened.
      if (stage === 'second') await compareAll(reason)
      return
    }
    const answer = await repeated(() => client.run(projectId, id), wait)
    if (!answer.ok) {
      ended(answer.error.code)
      return
    }
    const run = answer.data
    runTold(run)
    if (run.status === 'done') await readEnd(run)
    else if (!run.canResume) ended('not_resumable')
    else await compareAll(reason)
  }
  /**
   * A company is opened before the comparison, and the person unticks its rows only after it (decision 0034 §4): then
   * the upload it was opened under, which has no row yet, is undone, and what is needed is opened under another one. A
   * company that is opened again keeps its id, so the comparison stands. False: that failed, and why is said.
   */
  async function closeIdle(): Promise<boolean> {
    const { hasIdle, open } = await held().companiesNeeded()
    if (!hasIdle && open.length === 0) return true
    set({ isOpening: true })
    try {
      let all = open
      // Once it has rows it is never undone here: a company all of whose rows are written looks idle as well.
      if (hasIdle && ahead !== null && !hasWritten && state.run === null) {
        const undone = await undoRun({ client, projectId, person, wait }, ahead)
        if (!undone.ok) {
          set({ reason: undone.error.code })
          return false
        }
        ahead = null
        runId = newId()
        mappingId = null
        if (hasLeft()) return false
        set({ isCompanyLeft: false })
        await held().companiesClosed()
        all = (await held().companiesNeeded()).open
      }
      return all.length === 0 || (await openEach(all))
    } finally {
      set({ isOpening: false })
      if (hasLeft()) undoAhead()
    }
  }
  const write = (): Promise<void> =>
    act(['compared'], async () => {
      const ofFirst = stage === 'first' ? (state.compared?.toSend ?? 0) : 0
      const ofSecond = state.then?.compared?.toSend ?? 0
      // An upload that goes on ends also where no row is left; a new one is not opened for nothing.
      if (state.run === null && state.then?.run == null && ofFirst + ofSecond === 0) return
      if (state.compared?.sharing?.isAgreed === false) return
      set({ phase: 'writing', reason: null, progress: { done: 0, total: null } })
      let behind = 0
      if (stage === 'first') {
        if (!(await closeIdle())) {
          set({ phase: 'compared', progress: null })
          return
        }
        if (state.run !== null || ofFirst > 0) {
          const begun = await opened()
          if (begun === null) return
          hasWritten = true
          const { rows } = await held().startWriting()
          if (!(await writeParts(begun, held(), rows, 0, ofSecond))) return
          behind = state.progress?.done ?? 0
        }
      }
      await writeSecond(behind)
    })
  /** `behind`: rows the first upload has written, in the one progress of both. */
  async function writeSecond(behind: number): Promise<void> {
    const work = second()
    const wasFirst = stage === 'first'
    const isOpen = state.then?.run != null
    // What is there of the first ones is known only now.
    if (work !== null && hasWritten) setThen({ compared: await work.view() })
    const rows = work === null ? 0 : (await work.startWriting()).rows
    if (work === null || (rows === 0 && !isOpen)) {
      set({ phase: 'done', reason: null, progress: null })
      return
    }
    stage = 'second'
    set({ phase: 'writing', reason: null, progress: { done: behind, total: behind + rows } })
    if (stop.signal.aborted) {
      set({ phase: 'interrupted', reason: 'paused', progress: null })
      return
    }
    const begun = state.then?.run ?? (await beginSecond())
    if (typeof begun === 'string') {
      // Of an upload that has written nothing at all the comparison still stands.
      if (wasFirst && !hasWritten) stage = 'first'
      set({ phase: hasWritten ? 'interrupted' : 'compared', reason: begun, progress: null })
      return
    }
    hasWritten = true
    setThen({ run: begun })
    if (await writeParts(begun, work, rows, behind, 0)) set({ phase: 'done', progress: null })
  }
  /** False: it ended before the last part, and why is said. `after`: rows that are still to come then. */
  async function writeParts(
    begun: ImportRunView,
    work: RemoteSecond,
    rows: number,
    behind: number,
    after: number,
  ): Promise<boolean> {
    let run = begun
    // Whoever uploads is always told the numbers.
    const first = (run.opened ?? 0) + (run.changed ?? 0) + (run.asked?.records ?? 0)
    const planned = first + rows
    const total = behind + planned + after
    let done = behind + first
    let most: number = IMPORT_LIMITS.chunk.records
    runTold(run, null)
    set({ progress: { done, total } })
    for (;;) {
      const next = await work.nextChunk(person, planned, most)
      const id: string = run.id
      const part: number = (run.lastPart ?? 0) + 1
      sent = { part, text: next.text }
      const answer = await repeated(() => client.writeChunk(projectId, id, part, next.text), wait)
      if (!answer.ok) {
        const { code } = answer.error
        if (code === 'payload_too_large' && next.rows > 1) {
          most = Math.ceil(next.rows / 2)
          continue
        }
        // Of a taken id as well: with the comparison every new record gets another one, and so does what is linked to it.
        if (code === 'id_taken' || code === 'chunk_taken' || code === 'chunk_out_of_order')
          await readAgain(code)
        else ended(code)
        return false
      }
      run = answer.data.run
      done += next.rows
      set({ progress: { done, total } })
      await partWritten(answer.data)
      if (run.status === 'done') return true
      if (run.status !== 'writing') {
        ended('not_resumable')
        return false
      }
      await wait(IMPORT_LIMITS.pauseMs, stop.signal)
      if (stop.signal.aborted) {
        set({ phase: 'interrupted', reason: 'paused', progress: null })
        return false
      }
    }
  }
  const resume = (): Promise<void> => act(['interrupted'], () => readAgain(null))
  const leave = (): Promise<void> =>
    act(['interrupted', 'stopped'], async () => {
      const run = runNow()
      if (run === null) {
        if (stage === 'second') set({ phase: 'left', reason: null })
        return
      }
      const answer = await repeated(() => client.stopRun(projectId, run.id, person), wait)
      if (answer.ok) {
        runTold(answer.data)
        set({ phase: 'left', reason: null, isCompanyLeft: false })
      } else set({ reason: answer.error.code })
    })

  // --------------------------------------------------------------------------- the undoing
  const UNDONE_FROM = ['done', 'interrupted', 'stopped', 'left'] as const
  const tools = { client, projectId, person, wait }
  /** The second upload first: what its records are linked to stays as long as they do. */
  const toUndo = (): readonly ImportRunView[] =>
    [state.then?.run ?? null, state.run].flatMap((run) =>
      run === null || run.status === 'undone' ? [] : [run],
    )
  const toldOfUndoing = (now: ImportRunView): void => {
    if (now.id === state.run?.id) set({ run: now })
    else setThen({ run: now })
  }
  /** Left as they are by an upload that was undone before the other one could be. */
  let keptSoFar: UndoResponse['skipped'] = []
  /** Asks first, and writes nothing: `undo.changedSince` is what the person is told before they say yes. */
  const askUndo = (): Promise<void> =>
    act(UNDONE_FROM, async () => {
      const runs = toUndo()
      if (runs.length === 0) return
      let changedSince = 0
      const proposals = { open: 0, accepted: 0, closed: 0 }
      for (const run of runs) {
        const { id } = run
        const answer = await checkUndo(tools, id)
        // In another tab, or its last answer never came: on with the other one.
        if (!answer.ok && answer.error.code === 'already_undone') {
          toldOfUndoing({ ...run, status: 'undone', nextUndo: null })
          continue
        }
        const isRefused = answer.ok ? !answer.data.ok : answer.error.code === 'forbidden'
        if (isRefused || !answer.ok) {
          // With a no to one of them neither is undone.
          set({ reason: isRefused || answer.ok ? 'undo_refused' : answer.error.code, undo: null })
          return
        }
        changedSince += answer.data.changedSince
        proposals.open += answer.data.proposals?.open ?? 0
        proposals.accepted += answer.data.proposals?.accepted ?? 0
        proposals.closed += answer.data.proposals?.closed ?? 0
      }
      const isOver = toUndo().length === 0
      set({
        ...{
          reason: null,
          undo: { changedSince, proposals, skipped: isOver ? keptSoFar : [], partiesLeft: 0 },
        },
        ...(isOver ? { phase: 'undone', isCompanyLeft: false } : {}),
      })
    })
  const undo = (): Promise<void> =>
    act(UNDONE_FROM, async () => {
      const { undo: asked, phase } = state
      const runs = toUndo()
      if (runs.length === 0 || asked === null) return
      const { changedSince, proposals } = asked
      const total = runs.reduce((sum, { lastPart }) => sum + (lastPart ?? 0), 0)
      let behind = 0
      set({ phase: 'undoing', reason: null, progress: { done: 0, total } })
      for (const run of runs) {
        const parts = run.lastPart ?? 0
        const answer = await undoRun(tools, run, (undone) => {
          const progress = { done: behind + parts - (undone.run.nextUndo ?? 0), total }
          const skipped = [...keptSoFar, ...undone.skipped]
          toldOfUndoing(undone.run)
          const { partiesLeft } = undone
          set({ progress, undo: { changedSince, proposals, skipped, partiesLeft } })
        })
        if (!answer.ok) {
          // It goes on from the same button.
          set({ phase, reason: answer.error.code, progress: null })
          return
        }
        toldOfUndoing(answer.data.run)
        keptSoFar = [...keptSoFar, ...answer.data.skipped]
        behind += parts
      }
      set({ phase: 'undone', progress: null, isCompanyLeft: false })
    })

  /** Something was said of second records: these are asked about once more, beside the page. */
  const askAgain = (say: (work: RemoteSecond) => Promise<unknown>): Promise<void> =>
    actNext(['compared'], async () => {
      const rows = second()
      if (rows === null || then === undefined) return
      await say(rows)
      await compareSecondRows(rows, then.type, 1, true)
    })

  return {
    state: now,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    chooseFile,
    chooseSheet: (sheet: number) =>
      act(['sheets', 'mapping', 'questions', 'compared'], () => openSheet(sheet)),
    setHeading: (place: HeadingPlace) =>
      remap(async (one) => {
        await one.setHeading(place)
        return one.recognise(null, place)
      }),
    useMapping: (id: string | null) =>
      act(['mapping'], async () => {
        await mapped(await held().useMapping(id))
      }),
    setColumn: (at: number, path: string | null) => remap((one) => one.setColumn(at, path)),
    setPartMissing: (path: string, isMissing: boolean) =>
      remap((one) => one.setPartMissing(path, isMissing)),
    setOwner: (company) => remap((one) => one.setOwner(company)),
    toQuestions: () =>
      act(['mapping', 'questions', 'opens', 'compared'], async () => {
        if (state.mapping?.isReady !== true || isSecondOpen() || !(await fixesFirst())) return
        const questions = await held().questions()
        await askSecond()
        set({ phase: 'questions', reason: null, questions, compared: null, progress: null })
      }),
    answer: (question: number, choice: string) => ask((one) => one.answer(question, choice)),
    saySpelling: (id: string, to: string | null) =>
      actNext(['questions'], async () => {
        set({ reason: null, questions: await held().saySpelling(id, to) })
      }),
    acceptMarked: () =>
      ask(async (one) => {
        await second()?.acceptMarked()
        return one.acceptMarked()
      }),
    compare,
    sayFix,
    fixRows: (id: string, from: number, count: number) => held().fixRows(id, from, count),
    continueFixes,
    backToFixes,
    backToColumns,
    sayOpen: (id: string, said: OpenSaid) => sayOfOpens((one) => one.sayOpen(id, said)),
    saySplit,
    sayCompany: (id: string, said: CompanySaid | null) =>
      sayOfOpens((one) => one.sayCompany(id, said)),
    chooseOpenCompany: (id: string, company: string) =>
      sayOfOpens((one) => one.chooseOpenCompany(id, company)),
    tickOpens: (path: string, isTicked: boolean) =>
      sayOfOpens((one) => one.tickOpens(path, isTicked)),
    fillOpens: (type: string, field: string, text: string) =>
      sayOfOpens((one) => one.fillOpens(type, field, text)),
    openRows: (path: string, part: OpenPart, from: number, count: number) =>
      held().openRows(path, part, from, count),
    continueOpens,
    backToOpens,
    async fillRequired(path: string, text: string): Promise<boolean> {
      let isTaken = false
      await act(['compared'], async () => {
        const count = state.compared?.required.find((one) => one.path === path)?.count ?? 0
        isTaken = await held().fillRequired(path, text)
        if (isTaken) await compareRest(count)
      })
      return isTaken
    },
    choose: (key: string, id: string) =>
      act(['compared'], async () => {
        const one = state.compared?.many.find((each) => each.key === key)
        await held().choose(key, id)
        await compareRest(one?.count ?? 0)
      }),
    tick: (part: TickedPart, isTicked: boolean) =>
      act(['compared'], async () => {
        await lookAtSecond(await held().tick(part, isTicked))
      }),
    agreeSharing: (isYes: boolean) =>
      actNext(['compared'], async () => {
        set({ compared: await held().agreeSharing(isYes) })
      }),
    sayAlready: (index: number, said: AlreadySaid) =>
      actNext(['compared'], async () => {
        const { rows } = await held().sayAlready(index, said)
        if (rows > 0 && !(await compareRows(rows, true))) return
        const compared = await settled()
        if (compared !== null && (await compareSecond(true))) set({ compared })
      }),
    sayAllAlready: (isYes: boolean) =>
      actNext(['compared'], async () => {
        await compareRest((await held().sayAllAlready(isYes)).rows)
      }),
    alreadyRows: (part: AlreadyPart, from: number, count: number) =>
      held().alreadyRows(part, from, count),
    sayBound: (isYes: boolean) =>
      actNext(['compared'], async () => {
        await lookAtSecond(await held().sayBound(isYes))
      }),
    sayMoved: (part: MovedPart, said: MovedSaid) =>
      actNext(['compared'], async () => {
        const { rows } = await held().sayMoved(part, said)
        if (rows > 0) await compareRest(rows)
      }),
    sayMixed: (path: string, isRight: boolean) =>
      actNext(['compared'], async () => {
        await lookAtSecond(await held().sayMixed(path, isRight))
      }),
    list: (group: Group, from: number, count: number) => held().list(group, from, count),
    lines: (part: LinePart, from: number, count: number) => held().lines(part, from, count),
    leftCells: (from: number, count: number) => held().leftCells(from, count),
    redCells: (from: number, count: number) => held().redCells(from, count),
    told: (part: ToldPart, from: number, count: number) => held().told(part, from, count),
    problemReasons: () => held().problemReasons(),
    problemFile: (texts: ReasonTexts, ofSecond?: ReasonTexts) =>
      held().problemFile(texts, ofSecond),
    second: {
      setColumn: (at, path) => remap((one) => one.setSecondColumn(at, path)),
      answer: (question, choice) =>
        ask(async (one) => {
          await second()?.answer(question, choice)
          return one.questions()
        }),
      saySpelling: (id, to) =>
        actNext(['questions'], async () => {
          const questions = await second()?.saySpelling(id, to)
          if (questions !== undefined) setThen({ questions })
        }),
      tick: (part, isTicked) =>
        act(['compared'], async () => {
          const compared = await second()?.tick(part, isTicked)
          if (compared !== undefined) setThen({ compared })
        }),
      choose: (key, id) => askAgain((one) => one.choose(key, id)),
      sayAlready: (index, said) => askAgain((one) => one.sayAlready(index, said)),
      sayAllAlready: (isYes) => askAgain((one) => one.sayAllAlready(isYes)),
      alreadyRows: (part, from, count) => held().second.alreadyRows(part, from, count),
      list: (group, from, count) => held().second.list(group, from, count),
      lines: (part, from, count) => held().second.lines(part, from, count),
      leftCells: (from, count) => held().second.leftCells(from, count),
      redCells: (from, count) => held().second.redCells(from, count),
      told: (part, from, count) => held().second.told(part, from, count),
      problemReasons: () => held().second.problemReasons(),
      waitingRows: (from, count) => held().second.waitingRows(from, count),
    },
    write,
    cancel(): void {
      stop.abort()
      if (state.phase !== 'reading') return
      undoAhead()
      work?.close()
      set(begin(before ?? null))
    },
    resume,
    leave,
    askUndo,
    undo,
    close(): void {
      stop.abort()
      undoAhead()
      work?.close()
      listeners.clear()
    },
  }
}
