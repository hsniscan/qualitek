import type { MappingDocument, SavedMapping } from '../api/imports-schema.ts'
import type { Answers } from '../grid/paste/answers.ts'
import { SKIP, type Question } from '../grid/paste/questions.ts'
import {
  chosenOf,
  documentOf,
  fixOf,
  mergedOver,
  spellingOf,
  splitOf,
  type Chosen,
  type WhichAsked,
} from './mapping-document.ts'
import { headerHash } from './mapping-identity.ts'
import { recall, recognise, type Recognised } from './mapping-recall.ts'
import type { FixPattern, KeptFix } from './fix/fix-work.ts'
import type { HeadingPlace, ImportMapping } from './mapping.ts'
import type { SheetRow } from './read/contract.ts'
import type { SpellingAnswer, SpellingSaid } from './spelling-work.ts'
import type { SplitAnswer, SplitSaid } from './split-work.ts'
import type { ImportTarget } from './targets.ts'

// The mappings that are kept, for the file that is open (decision 0034 §6): it stands beside the rows, in the Worker.

export interface KnownView {
  /**
   * `exact`: it has these very headings. `part`: most of them. `several`: more than one mapping has, and the person
   * chooses (`useMapping`).
   */
  readonly kind: 'exact' | 'part' | 'several'
  /** What the mapping is called; of several: empty. */
  readonly name: string
  readonly among: readonly Pick<SavedMapping, 'id' | 'name' | 'usedAt'>[]
  /** Nothing is asked about the columns: their page is passed over. */
  readonly goesOn: boolean
}
/** Of a question about how the cells are read. */
export interface AnsweredBefore {
  /** This very question was answered in an earlier upload. */
  readonly isKnown: boolean
  /** The answer to the last question of this kind. */
  readonly last: string | null
}
/** What is sent to be kept. */
export interface MappingToKeep {
  /** Null: a new one. */
  readonly own: Pick<SavedMapping, 'id' | 'name' | 'version'> | null
  readonly headerHash: string
  readonly document: MappingDocument
}

/** `isSame`: to this very question. */
function answerIn(answers: Answers, { doubt }: Question, isSame: boolean): string | null {
  const [path = ''] = doubt.columns
  if (doubt.kind === 'nothing') {
    const { nothing } = answers
    const isSeen =
      doubt.words.every((word) => nothing?.words.includes(word)) &&
      doubt.columns.every((one) => nothing?.columns.includes(one))
    return nothing !== null && (!isSame || isSeen) ? nothing.choice : null
  }
  const kinds = {
    date_order: answers.dateOrder,
    decimal_sign: answers.decimalSign,
    percent: answers.percent,
    empty_part: answers.emptyPart,
  }
  const all = kinds[doubt.kind]
  const isAnswered = doubt.columns.every(
    (one) => answers.skipped[one] === doubt.basis || all[one]?.basis === doubt.basis,
  )
  if (isSame && !isAnswered) return null
  return answers.skipped[path] === undefined ? (all[path]?.choice ?? null) : SKIP
}

export class MappingMemory {
  #saved: readonly SavedMapping[] = []
  #found: Recognised | null = null
  /** Laid over the headings. */
  #used: SavedMapping | null = null
  /** The one this file changes; null: it gets one of its own. */
  #own: SavedMapping | null = null
  /** What this person last left, or began with: only what differs from it is their change. */
  #base: MappingDocument | null = null
  #sent: MappingDocument | null = null

  /** The heading is somewhere else, or the file is another one. */
  forget(): void {
    this.#found = null
    this.#take(null)
  }
  #take(one: SavedMapping | null): void {
    this.#used = one
    this.#own = this.#found?.kind === 'exact' ? one : null
    this.#base = one?.document ?? null
  }

  /** `saved` null: those there are. Where the heading is; null: no mapping is of this file. */
  async recognise(
    rows: readonly SheetRow[],
    width: number,
    saved: readonly SavedMapping[] | null,
    at: HeadingPlace | null,
  ): Promise<HeadingPlace | null> {
    this.#saved = saved ?? this.#saved
    this.#found = await recognise(rows, width, this.#saved, at)
    const [only, ...others] = this.#found?.among ?? []
    this.#take(others.length === 0 ? (only ?? null) : null)
    return this.#found?.place ?? null
  }
  /** One of several; null: none of them, and what comes of it is another one. */
  use(id: string | null): void {
    const one = this.#found?.among.find((each) => each.id === id) ?? null
    if (one === null) this.#found = null
    this.#take(one)
  }

  recall(
    mapping: ImportMapping,
    targets: readonly ImportTarget[],
    hasData: (at: number) => boolean,
  ): ImportMapping {
    return this.#used === null ? mapping : recall(this.#used.document, mapping, targets, hasData)
  }
  view({ recalled }: ImportMapping, isReady: boolean): KnownView | null {
    const { kind, among = [] } = this.#found ?? {}
    if (kind === undefined) return null
    if (this.#used === null) {
      const all = among.map(({ id, name, usedAt }) => ({ id, name, usedAt }))
      return { kind: 'several', name: '', among: all, goesOn: false }
    }
    const goesOn = kind === 'exact' && isReady && recalled?.news.includes(true) !== true
    return { kind, name: this.#used.name, among: [], goesOn }
  }
  answered({ recalled }: ImportMapping, question: Question): AnsweredBefore {
    if (recalled === undefined) return { isKnown: false, last: null }
    return {
      isKnown: answerIn(recalled.answers, question, true) !== null,
      last: answerIn(recalled.before, question, false),
    }
  }
  /** The record that was chosen for a text of the file in an earlier upload. */
  chosen(asked: WhichAsked): string | null {
    const document = (this.#own ?? this.#used)?.document
    return document === undefined ? null : chosenOf(document, asked)
  }

  /** What was said of cells that name several records. */
  split(path: string, kind: string): SplitSaid | null {
    const document = (this.#own ?? this.#used)?.document
    return document === undefined ? null : splitOf(document, path, kind)
  }

  /** Which option a text means in columns that have one list. */
  spelling(paths: readonly string[], text: string): SpellingSaid | null {
    const document = (this.#own ?? this.#used)?.document
    return document === undefined ? null : spellingOf(document, paths, text)
  }

  /** What was said of moving values like these; it is shown, and nothing is moved by it. */
  fix(pattern: FixPattern): string | null {
    const document = (this.#own ?? this.#used)?.document
    return document === undefined ? null : fixOf(document, pattern)
  }

  /** `theirs`: as somebody else has left it meanwhile. Null: without a heading there is nothing to know it by. */
  async toKeep(
    mapping: ImportMapping,
    targets: readonly ImportTarget[],
    hasData: (at: number) => boolean,
    chosen: readonly Chosen[],
    theirs: SavedMapping | null,
    splits: readonly SplitAnswer[] = [],
    spellings: readonly SpellingAnswer[] = [],
    fixes: readonly KeptFix[] = [],
  ): Promise<MappingToKeep | null> {
    const hash = mapping.place.rows === 0 ? null : await headerHash(mapping.headings)
    if (hash === null) return null
    const mine = documentOf(mapping, targets, hasData, chosen, splits, spellings, fixes)
    this.#sent = mine
    const own = this.#own?.headerHash === hash ? this.#own : null
    const over = (theirs ?? own ?? this.#used)?.document
    // With nothing to begin with it is all theirs, also over what a lost answer of their own left there.
    const base = this.#base
    const document = over === undefined || base === null ? mine : mergedOver(over, base, mine)
    return { own: theirs ?? own, headerHash: hash, document }
  }
  kept(saved: SavedMapping): void {
    this.#own = saved
    this.#base = this.#sent
    this.#saved = [saved, ...this.#saved.filter(({ id }) => id !== saved.id)]
  }
}
