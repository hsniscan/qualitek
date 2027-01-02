/**
 * The upload of a file as the server and the page say it to each other (decision 0034, its contract). Types and lists of
 * codes; the page has its own schemas of the answers, and a test holds the two together. No name of a record type or of
 * a field stands here (rule 1).
 */
import type { JsonValue } from '@qualitek/definition'
import type { ScopedDb } from '@qualitek/db/query'
import type { ToldValue } from '../../access/told.ts'
import type { Access } from '../../access/types.ts'
import type { FieldCode } from '../model/errors.ts'
import type { RecordReader } from '../read/load.ts'
import type { SkippedRecord } from '../undo/undo-operation.ts'
import type { RowCode } from '../write/refused.ts'

// ----------------------------------------------------------------------------- an upload and its chunks
export type RunStatus = 'writing' | 'done' | 'stopped' | 'undoing' | 'undone'

/** There is no other way from one to another. Asked by `mayMove`, not by the database. */
export const RUN_MOVES: Readonly<Record<RunStatus, readonly RunStatus[]>> = {
  writing: ['done', 'stopped', 'undoing'],
  stopped: ['undoing'],
  done: ['undoing'],
  undoing: ['undone'],
  undone: [],
}
export const mayMove = (from: RunStatus, to: RunStatus): boolean => RUN_MOVES[from].includes(to)

/** What the parts so far asked for and took back. What became of it since is not in it. */
export interface AskedOfRun {
  /** Rows of which nothing else came. */
  readonly records: number
  readonly proposed: number
  /** Values that waited before: gone with nothing asked for in their place, and gone for another one. */
  readonly withdrawn: number
  readonly replaced: number
}
export interface ImportRunView {
  readonly id: string
  readonly type: string
  readonly status: RunStatus
  /** Being written or undone, and no part came for `staleAfterMs`, by the clock of the server. */
  readonly isStale: boolean
  /**
   * This and every number below: null for who is neither told the name of the file nor may undo the upload, all of them
   * together. 0: no part yet.
   */
  readonly lastPart: number | null
  /** The last part that is not undone; null also when there is none. */
  readonly nextUndo: number | null
  readonly planned: number | null
  readonly opened: number | null
  readonly changed: number | null
  readonly refused: number | null
  readonly texts: number | null
  /** Null for everybody but who uploads and those who may import records of every company. */
  readonly fileName: string | null
  /** Only for who uploads. */
  readonly fileHash: string | null
  readonly canResume: boolean
  /** Not undone, and theirs or of a type they may change (and delete, when it opened any) for every company. */
  readonly canUndo: boolean
  /** Of the whole upload, in the answers about it alone, never in a list; only when there is any (AskedOfRun). */
  readonly asked?: AskedOfRun
}

/** PUT /imports/:runId. Writes no record. */
export interface RunRequest {
  readonly person: string
  readonly type: string
  /** An entry of `imports` of the definition. */
  readonly importId: string
  readonly mappingId: string | null
  readonly fileName: string
  readonly fileHash: string
  readonly fileRows: number
  /**
   * Of a file that was taken out of a table: what `export/open` calls it (OpenedMarks). Uploads with the same one read
   * the same file (decision 0035 §5). It gives no right.
   */
  readonly fileSource?: string | undefined
}

interface ImportRowBase {
  readonly id: string
  readonly type: string
  /** In the file. Not written into the record. */
  readonly row: number
  /** Path -> the text that does not fit there. */
  readonly texts?: Readonly<Record<string, string>>
}
export type ImportRow =
  | (ImportRowBase & { readonly op: 'create'; readonly values: JsonValue })
  | (ImportRowBase & {
      readonly op: 'update'
      /** As it was compared. */
      readonly version: number
      readonly changes: JsonValue
      /** Only of a file that was taken out of the table: places the person deleted the value of (clears.ts). */
      readonly clears?: readonly string[]
    })

/** POST /imports/:runId/chunks/:part, from 1, one after the other. */
export interface ChunkRequest {
  readonly person: string
  /** Written and still to come; told anew when it goes on after a break. */
  readonly planned: number
  /** Empty only in the last one. */
  readonly rows: readonly ImportRow[]
  readonly last: boolean
  /** The page knows that a value may wait for a yes (decision 0034 §7); left out, a row with one is refused for it. */
  readonly proposes?: boolean | undefined
}

/** Why a row is not written, besides what is said of any record. */
export const IMPORT_ONLY_CODES = [
  /** No right to open one, or the entry only updates. */
  'no_create',
  /** A part of its number cannot be read, or what it stands on is not found. */
  'key_text',
  'party_unknown',
  'required',
  /** Two rows of the file for one record, which do not say the same. The page says it. */
  'key_twice',
  /** The person sees the record and may not change it. */
  'closed',
] as const
/** An upload approves nothing. */
export type ImportRowCode = Exclude<RowCode, 'doubt_gone'> | (typeof IMPORT_ONLY_CODES)[number]

export interface ImportFieldError {
  readonly path: string
  readonly code: FieldCode
}
export interface RefusedRow {
  readonly id: string
  readonly row: number
  readonly code: ImportRowCode
  readonly fields: readonly ImportFieldError[]
}
export interface ChunkResponse {
  readonly part: number
  readonly replayed: boolean
  readonly written: readonly { readonly id: string; readonly version: number }[]
  readonly unchanged: readonly string[]
  readonly refused: readonly RefusedRow[]
  /** The text was not written: a value stands there, or a link the person does not see. Which one is not said. */
  readonly kept: readonly { readonly id: string; readonly row: number; readonly path: string }[]
  /** Values this part has asked for: each waits for somebody to say yes. */
  readonly proposed: number
  /**
   * Only of a part that `proposes`: values that were neither written nor asked for. `stands`: the main company has
   * another one there; `waits`: the same is asked for already; `text`: no value the field can hold, where values are asked
   * for or what is decided together with it waits; `new`: the record was
   * only opened by this part.
   */
  readonly left?: readonly {
    readonly id: string
    readonly row: number
    readonly path: string
    readonly why: 'stands' | 'waits' | 'text' | 'new'
  }[]
  /** Only when there is any: where the side waited for a value, and waits no longer. */
  readonly withdrawn?: readonly {
    readonly id: string
    readonly row: number
    readonly path: string
  }[]
  /** Only when there is any: how many values that waited gave way to another one this part has asked for. */
  readonly replaced?: number
  readonly run: ImportRunView
}

/** POST /imports/:runId/stop */
export interface StopRequest {
  readonly person: string
}
/** POST /imports/:runId/undo/check. Writes nothing. */
export interface UndoCheckRequest {
  readonly person: string
  /** `next` of the answer before; null: from the end. */
  readonly before: number | null
}
export interface UndoCheckResponse {
  /** False: a record of it may not be undone by this person, and the undoing does not begin. */
  readonly ok: boolean
  /** Null: every part was asked. */
  readonly next: number | null
  /** Records somebody changed since; one that stands in several parts is counted in the last of them. */
  readonly changedSince: number
  /**
   * Only of an upload that asked for values or took some back: those that still wait and would be taken back, those that
   * stay, and `closed`: what waited before and was taken back by the upload. Undoing does not bring these back.
   */
  readonly proposals?: {
    readonly open: number
    readonly accepted: number
    readonly closed: number
  }
}
/** POST /imports/:runId/undo */
export interface UndoRequest {
  readonly person: string
  /** `nextUndo` as it is expected; 0: the upload has no part. */
  readonly part: number
}
export interface UndoResponse {
  readonly part: number
  readonly replayed: boolean
  readonly reverted: number
  readonly skipped: readonly SkippedRecord[]
  /**
   * Companies the upload opened that nothing uses any more and that stay open: the person has no right to close them.
   * 0 before the upload is undone as a whole.
   */
  readonly partiesLeft: number
  /** Only of an upload that asked for values: how many were accepted since. They are written by others, and stay. */
  readonly accepted?: number
  readonly run: ImportRunView
}

/** Refusals of a whole request that only an upload has. All are 409. */
export const IMPORT_CODES = [
  /** There is another upload with the id. */
  'run_taken',
  /** The part is written, with other rows. */
  'chunk_taken',
  'chunk_out_of_order',
  /** It was stopped, or is being undone. */
  'not_resumable',
  /** Who uploads belongs to another company by now. */
  'party_changed',
  'already_undone',
  /** A record that is to be opened is there already: nothing of the part is written. */
  'id_taken',
] as const
export type ImportCode = (typeof IMPORT_CODES)[number]

// ----------------------------------------------------------------------------- the comparison
export type Cell =
  /** Read; of a link or a company the id the person chose; of a list of links also several. */
  | { readonly value: JsonValue }
  /**
   * Of a link or a company: the text of the file, which the server looks up. `chosen`, of a list of links alone: for a
   * `text` of `many` the id of the record the person chose.
   */
  | { readonly ref: string; readonly chosen?: Readonly<Record<string, string>> | undefined }
  | { readonly text: string }

/**
 * Of a row of a file that was taken out of this table (decision 0035 §5). The mark is opened by the server and gives no
 * right: whoever sends a wrong list of `touched` only says another thing of their own file.
 */
export interface OwnRow {
  /** As it stands in the file, also where the page could not open it. */
  readonly mark: string
  /**
   * Paths of cells that are not as they were taken out; of a mark that is not known, every path. A record that is there
   * is compared in these alone; a new one is opened with all cells.
   */
  readonly touched: readonly string[]
  /**
   * Of `touched` the cells that are as they were taken out, in places an upload of this file has changed since
   * (`again` of OpenedMarks): the program has another value than the file by now.
   */
  readonly again?: readonly string[] | undefined
  /**
   * Of `touched` the cells whose value the person deleted (§6). Never in `cells`: an empty cell says nothing. What may
   * not be emptied is told in `notCleared`, and where nothing stands nothing is said.
   */
  readonly clears?: readonly string[] | undefined
  /** Of a row whose number was touched: the columns it says nothing in. Asked for of a record the file has opened. */
  readonly empty?: readonly string[] | undefined
  /** What the person said to `moved`. What is not open to them (any more) is answered with `moved` again. */
  readonly answer?: MovedAnswer | undefined
}
export type MovedAnswer =
  /** The record of the mark gets the number of the row. */
  | { readonly do: 'renumber' }
  /** A record of its own, with all cells of the row. */
  | { readonly do: 'new' }
  /** One of `holders` is changed; of the row only what was touched. */
  | { readonly do: 'other'; readonly id: string }

/** POST /records/:type/import/compare. Only reads. */
export interface CompareRequest {
  readonly importId: string
  /** Of an upload that goes on after a break. */
  readonly runId: string | null
  /** As of the upload: what its earlier uploads wrote is no change by somebody else. */
  readonly fileSource?: string | undefined
  /** `key`: every key field of the type; of a link the id of a record, or of another one that is opened. */
  readonly opens: readonly {
    readonly type: string
    readonly id: string
    readonly key: Readonly<Record<string, JsonValue>>
  }[]
  /** As of a chunk; left out, a value the person could only ask for is told as `locked`. */
  readonly proposes?: boolean | undefined
  /** Link -> the link that stands in for it; empty: none does. */
  readonly standIn: Readonly<Record<string, string>>
  readonly rows: readonly {
    readonly row: number
    /** One of `similar` that the person chose. */
    readonly as: string | null
    readonly cells: Readonly<Record<string, Cell>>
    readonly own?: OwnRow | undefined
  }[]
}

export type Side = { readonly value: JsonValue } | { readonly text: string } | null
/** A value the side of the person waits for. `by`: the colleague who asked for it; null: the person. */
export interface Waited {
  readonly asked: Side
  readonly by: ToldValue | null
}
export interface ChangedCell {
  readonly path: string
  readonly now: Side
  /** Of a list of links only those that are added. */
  readonly next: Side
  /**
   * Parts of the text that stands there (`now`) which `next` does not link: they would be gone. Written only with the
   * text itself beside the links, `{ add, drops: now.text }`, once the person has agreed.
   */
  readonly drops?: readonly string[]
  readonly wasEmpty: boolean
  /**
   * This upload wrote it, and another operation changed it since. Of an own row: it was changed since the file was
   * taken out, or nobody can say (`sinceUnknown`).
   */
  readonly changedSince: boolean
  /** Only with `changedSince`, of an own row: the person is not told of its changes, or the file never showed it. */
  readonly sinceUnknown?: true
  /** Only with `changedSince`: nobody but uploads of this file changed it, and the file has the value of before. */
  readonly isAgain?: true
  /** It will wait for the main contractor: in an empty place others fill, or together with a value that is replaced. */
  readonly approval: 'fill' | 'replace' | null
  /** Only when it `proposes`, and another value waits there: it is taken back for this one. */
  readonly waited?: Waited
}
/** A value that is deleted in the file and stands in the program (§6). */
export interface ClearedCell extends Pick<
  ChangedCell,
  'path' | 'now' | 'changedSince' | 'sinceUnknown' | 'isAgain' | 'approval' | 'waited'
> {
  /** A rule writes the field, and may fill it again. */
  readonly isOfRule?: true
}
/**
 * `number`: a part of it; `party`: whose the record is; `loaded`: a result that was uploaded; `hidden`: a link stands
 * there that the person is not told of; `no_right`: they may not write it.
 */
export type NotClearedWhy = 'number' | 'required' | 'party' | 'loaded' | 'hidden' | 'no_right'
export interface Similar {
  readonly id: string
  readonly key: string
  /**
   * Written almost alike; a part of the number is not in the file; the same number where the stand-in is the same, and
   * the row or the record names no holder but it.
   */
  readonly why: 'spelling' | 'no_part' | 'stand_in'
  /** Its holder has the number of its stand-in, and its own number is written the same: many may be asked at once.
   *  Never one that this upload has opened itself. */
  readonly stoodIn: boolean
  /** The person may write the record, the parts of its number included; one the program gives stays as it is. */
  readonly canWrite: boolean
}
interface Compared {
  readonly row: number
  /**
   * Links and companies that were found: path -> id. Of a list of links without places all its ids, and none as long as
   * a part of the cell is not found or not chosen.
   */
  readonly links: Readonly<Record<string, string | readonly string[]>>
  /** Written as a text that does not fit, links that were not found included. */
  readonly texts: Readonly<Record<string, string>>
  /** Several records the person sees have the number: they choose. Of a list `text` is the part, and there may be more. */
  readonly many: readonly {
    readonly path: string
    readonly text: string
    readonly ids: readonly string[]
  }[]
  readonly kept: readonly { readonly path: string; readonly text: string }[]
  readonly doubts: readonly { readonly path: string; readonly rule: string }[]
  /**
   * The mark of the row is not known: its record is gone, closed to the person or was never there, which is not said.
   * The rest is the answer to the row by its number of today. Nothing of it is chosen beforehand.
   */
  readonly lost?: true
  /**
   * Only of an own row that was copied and whose record an upload of this file has opened: all its cells are of that
   * record. Of `empty` those that the file has filled itself are told in `clears`.
   */
  readonly fromFile?: true
  /** Only when there is any: places whose value was deleted in the file, and why it is not deleted here. */
  readonly notCleared?: readonly { readonly path: string; readonly why: NotClearedWhy }[]
  /**
   * Only of an own row, and only when there is any: links of a list that the person took out of a touched cell and that
   * still stand. An upload only adds, so they stay.
   */
  readonly takenOut?: readonly {
    readonly path: string
    readonly links: readonly { readonly id: string; readonly key: string }[]
  }[]
}
interface Whose {
  /**
   * The company the record is of, or a new one would be of as the row says it; null: the person does not see that
   * there, or nobody says it. Left out where records of the type are of no company.
   */
  readonly party?: string | null
}
interface Found extends Whose {
  readonly id: string
  readonly version: number
  readonly key: string
}
export type CompareAnswer = Compared &
  (
    | (Whose & {
        readonly is: 'new'
        readonly similar: readonly Similar[]
        /** Only when it `proposes`: places left out of the new record, which can be asked for once it is there. */
        readonly leftOut?: readonly string[]
      })
    /** One with the number is in the bin. */
    | (Whose & { readonly is: 'binned'; readonly key: string })
    | (Found & { readonly is: 'same' })
    /**
     * Only of an own row: `id`, `version` and `key` are the record of its mark as it is today, and the number in the row
     * was touched and is not its number. The person says what it is (`own.answer`).
     */
    | (Found & {
        readonly is: 'moved'
        /**
         * False with something in `kept`: links of the record that would be left on another ground than the new number,
         * which the writer refuses. Where the person is not told of the link it is the touched part itself.
         */
        readonly canRenumber: boolean
        readonly canOpen: boolean
        /** Who has the number today, as far as the person sees: then neither of the two above is open. */
        readonly holders: readonly {
          readonly id: string
          readonly version: number
          readonly key: string
        }[]
      })
    | (Found & {
        readonly is: 'differs'
        /** It was found by a number it had. */
        readonly formerKey: string | null
        readonly cells: readonly ChangedCell[]
        readonly locked: readonly string[]
        /** Only when there is any. Nothing of it is chosen beforehand. */
        readonly clears?: readonly ClearedCell[]
        /** The three below only when it `proposes`. Another value of the main company stands there, and stays. */
        readonly stands?: readonly {
          readonly path: string
          readonly now: Side
          readonly next: Side
        }[]
        /**
         * The same side has asked for the same value already. The page sends these with the row as well: the part is told
         * all the file says of values that are decided together.
         */
        readonly waits?: readonly string[]
        /**
         * What the side waits for and would be taken back with the row, as the file says what stands there or brings a
         * value that is written at once. `next`: what the page sends for it in `changes`.
         */
        readonly withdraws?: readonly (Waited & {
          readonly path: string
          readonly now: Side
          readonly next: Side
        })[]
      })
    | {
        readonly is: 'refused'
        readonly code: ImportRowCode
        readonly fields: readonly ImportFieldError[]
      }
  )
/** In the order of the request. */
export interface CompareResponse {
  readonly rows: readonly CompareAnswer[]
}

// ----------------------------------------------------------------------------- what is not there yet
/** POST /records/:type/import/opens. Only reads. */
export interface OpensRequest {
  readonly importId: string
  readonly opens: readonly {
    readonly type: string
    readonly id: string
    /** As of a comparison: a part that is a link has the id of a record, or of another one that is opened. */
    readonly key: Readonly<Record<string, JsonValue>>
    /** What all rows of the file say of it; links and companies by their id. */
    readonly values: Readonly<Record<string, JsonValue>>
  }[]
}
export interface OpensResponse {
  /** What the links of `open` point to, each after those its own records point to. */
  readonly types: readonly {
    readonly type: string
    readonly canOpen: boolean
    /** Where `canOpen` is false the roles that may; null: the person does not see the roles, or there is no need. */
    readonly roles: readonly { readonly tr: string; readonly en: string }[] | null
  }[]
  /** In the order of the request. */
  readonly opens: readonly {
    readonly id: string
    /** Records the person sees that are written almost the same, on the same record or company; at most 5. */
    readonly similar: readonly { readonly id: string; readonly key: string }[]
    /** Others of the list that are; at most 5. */
    readonly like: readonly string[]
    /** Fields that are empty and may not be. */
    readonly required: readonly string[]
    /** Why it could not be written, apart from `required`. */
    readonly code: string | null
  }[]
}

// ----------------------------------------------------------------------------- values that stand in a wrong column
export interface Move {
  readonly from: string
  readonly to: string
}
/** The one form, whoever makes it: the rules of today, or what is suggested later. */
export interface FixProposal {
  readonly id: string
  readonly origin: 'rule' | 'suggested'
  /** Of one row, all of them together. */
  readonly moves: readonly Move[]
  /** Several places are open to the one value: `moves` is empty and the person chooses. */
  readonly choices: readonly string[] | null
  readonly rows: readonly (readonly [first: number, last: number])[]
  readonly count: number
  /** At most 3. */
  readonly examples: readonly RowSoFar[]
}
export interface RowSoFar {
  readonly row: number
  readonly cells: Readonly<Record<string, string>>
}
export type FixAnswer =
  | { readonly id: string; readonly do: 'move'; readonly to?: string }
  | { readonly id: string; readonly do: 'leave' }
/** Asked before a proposal is shown and again before it is used. The mapping says which columns are closed to it. */
export type FixCheck = (proposal: FixProposal, row: RowSoFar, mapping: MappingDocument) => boolean

// ----------------------------------------------------------------------------- the mapping that is kept
/** `suggested` counts for nothing until a person says yes. */
export type Origin = 'person' | 'name' | 'suggested'
export interface MappedColumn {
  readonly group: string
  readonly name: string
  readonly nth: number
  /** Only of a heading that comes more than once: the nearest one that comes once, and how many columns away it is. */
  readonly left: string | null
  readonly left_gap: number | null
  readonly right: string | null
  readonly right_gap: number | null
  readonly path: string | null
  readonly place: string | null
  readonly origin: Origin
}
export interface MappingDocument {
  readonly form: 1
  readonly header_rows: 1 | 2
  readonly columns: readonly MappedColumn[]
  readonly values: readonly {
    readonly path: string
    readonly text: string
    readonly to: JsonValue
    readonly origin: Origin
  }[]
  readonly answers: readonly {
    readonly path: string
    readonly question: string
    readonly seen: string
    readonly answer: string
    readonly origin: Origin
  }[]
  readonly fixes: readonly {
    readonly moves: readonly Move[]
    readonly choices: readonly string[] | null
    /** 'move', 'leave', or the path that was chosen. Shown the next time, never chosen beforehand. */
    readonly answer: string
    readonly origin: Origin
  }[]
}

// ----------------------------------------------------------------------------- what the parts of the server call of one another
/** The rights of an upload: create and update of the type only from permits whose role may import it as well. */
export type ImportingAccess = (access: Access, type: string) => Access
/** The uploads of these operations, by operation.id. */
export type ImportRunsOf = (
  tx: ScopedDb,
  reader: Pick<RecordReader, 'access' | 'userId' | 'at'>,
  operationIds: readonly string[],
) => Promise<ReadonlyMap<string, ImportRunView>>
/** Whether the person may put another value where one stands, without anybody's yes. */
export type MayReplace = (access: Access, type: string, path: string) => boolean
