import type { SavedMapping } from '../api/imports-schema.ts'
import type { Party } from '../api/project-people-client.ts'
import type { HeadingPlace } from './mapping.ts'
import { SheetWork, type MappingView, type OpenedFile, type WorkSetup } from './sheet-work.ts'
import { isOwnerShut } from './entry.ts'
import { inOneFile, type ReasonTexts } from './problems/problem-file.ts'
import type { openWorkbook } from './read/client.ts'

// A file whose rows are read twice (decision 0034 §6): once for the records of the table, and once for records of
// another type that are linked to them. Each reading is a SheetWork with its own columns, answers and ticks; here is
// only what they have to agree about: a column goes to one of them, and a second record follows the first of its row.

/**
 * `none`: no column of the file is one of theirs, and everything is as if they were not there. `no_number`: some are,
 * without the number they are found by, and none of them is written. `open`: a column of them is asked about.
 */
export type SecondStatus = 'none' | 'no_number' | 'open' | 'ready'
export interface SecondMapping {
  readonly status: SecondStatus
  /** The same columns as of the first reading, as far as they go to a second record. */
  readonly columns: MappingView['columns']
  /** Places of the columns that are asked about, where `status` is `open`. */
  readonly open: readonly number[]
}

export class ThenWork extends SheetWork {
  readonly #openBook: typeof openWorkbook
  #second: SheetWork | null = null
  #first: MappingView | null = null
  #view: MappingView | null = null
  #isOwnerShut = false

  constructor(open: typeof openWorkbook) {
    super(open)
    this.#openBook = open
  }

  /** The reading of the second records, for the page as well (work-port.ts). */
  get second(): SheetWork {
    if (this.#second === null) throw new Error('the rows are read once')
    return this.#second
  }

  override openFile(file: Blob, setup: WorkSetup): Promise<OpenedFile> {
    const { then } = setup
    this.#first = null
    this.#view = null
    this.#second = null
    this.#isOwnerShut = isOwnerShut(setup.table)
    if (then !== undefined) {
      this.#second = new SheetWork(this.#openBook, {
        then,
        hostOf: (row) => this.hostOf(row),
        hostKeyOf: (row) => this.hostKeyOf(row),
      })
      const { lists } = setup.table
      this.#second.begin({
        table: { recordType: then.type, columns: then.columns, lists },
        ...{ entry: then.entry, context: setup.context },
      })
    }
    return super.openFile(file, setup)
  }

  override setHeading(place: HeadingPlace): MappingView {
    const view = super.setHeading(place)
    this.#second?.shareSheet(this)
    this.#view = this.#second?.setHeading(view.place) ?? null
    return this.#matched(view)
  }
  override async recognise(
    saved: readonly SavedMapping[] | null,
    at: HeadingPlace | null = null,
  ): Promise<MappingView> {
    const view = await super.recognise(saved, at)
    await this.recogniseSecond(null, view)
    return this.#matched(view)
  }
  /** The heading is where the first reading has it. */
  async recogniseSecond(
    saved: readonly SavedMapping[] | null,
    first: MappingView | null = this.#first,
  ): Promise<void> {
    if (this.#second === null || first === null) return
    const view = await this.#second.recognise(saved, first.place)
    // Which of several it is, is not worth a question of its own: the headings say it.
    this.#view = view.known?.kind === 'several' ? this.#second.useMapping(null) : view
    this.#matched(first)
  }
  override useMapping(id: string | null): MappingView {
    const before = this.#first?.place
    const view = super.useMapping(id)
    if (this.#second !== null && JSON.stringify(before) !== JSON.stringify(view.place))
      this.#view = this.#second.setHeading(view.place)
    return this.#matched(view)
  }
  override setColumn(at: number, path: string | null): MappingView {
    const view = super.setColumn(at, path)
    if (this.#second !== null && (view.columns[at]?.path ?? null) === path)
      this.#view = this.#second.setColumn(at, null)
    return this.#matched(view)
  }
  /** The column is one of the second records, and no longer one of the first. */
  setSecondColumn(at: number, path: string): MappingView {
    this.#view = this.second.setColumn(at, path)
    const isTaken = this.#view.columns[at]?.path === path
    if (!isTaken && this.#first !== null) return this.#first
    return this.#matched(super.setColumn(at, null))
  }
  override setPartMissing(path: string, isMissing: boolean): MappingView {
    return this.#matched(super.setPartMissing(path, isMissing))
  }
  override setOwner(company: Pick<Party, 'id' | 'name'> | null): MappingView {
    return this.#matched(super.setOwner(company))
  }

  /** A heading both know is one of the first. */
  #matched(first: MappingView): MappingView {
    this.#first = first
    const second = this.#second
    if (second === null) return first
    for (const { at, path } of first.columns) {
      const other = this.#view?.columns[at]
      if (path === null || other === undefined) continue
      const isAsked = this.#view?.open.includes(at) === true
      if (other.path !== null || isAsked) this.#view = second.setColumn(at, null)
    }
    this.setSeconds(this.secondMapping()?.status === 'ready')
    return first
  }
  /** `ofSecond`: the words of the reasons of the second records. */
  override problemFile(texts: ReasonTexts, ofSecond: ReasonTexts = new Map()): Blob {
    const own = this.problemRows(texts)
    if (this.secondMapping()?.status !== 'ready') return this.fileOfRows(own)
    const second = this.second.problemRows(ofSecond)
    return this.fileOfRows(inOneFile(own, second, (row) => this.cellsOfRow(row)))
  }
  /** Null: the rows are read once. */
  secondMapping(): SecondMapping | null {
    const view = this.#view
    if (view === null) return null
    const { columns, open, key, owner } = view
    const hasAny = columns.some(({ path }) => path !== null)
    // Whose a second record is, is said by the first: a type that asks for it besides is not written from here.
    const isFound = !this.#isOwnerShut && key.kind === 'ready' && owner === null
    const found = open.length > 0 ? 'open' : 'ready'
    return { columns, open, status: isFound ? found : hasAny ? 'no_number' : 'none' }
  }
}
