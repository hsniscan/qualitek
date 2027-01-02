/**
 * What the server and the page say to each other about a table that is taken out to Excel (decision 0035 §8). Pure: the
 * page reads it too.
 *
 * The keys. `cellKey` is 16 bytes written in base64url without padding (22 characters). The key of one field is
 *
 *   fieldKey = base64url(first 16 bytes of HMAC-SHA256(key = the 16 bytes of cellKey, message = UTF-8 of the path))
 *
 * with the path as the request has it ('weight', 'left.heat', 'box.box_no'), again 22 characters without padding.
 * `exports/rows` gives the `cellKey` of each row, from which the page works the field keys out; `export/open` gives the
 * field keys themselves, of the fields the person sees. Both sides are held to FIELD_KEY_VECTORS.
 */
import type { ListRequest } from '../read/list-records.ts'
import type { ReadRecord } from '../read/read-records.ts'

export const EXPORT_LIMITS = {
  /** Records and columns of one `export/rows`. */
  rows: 200,
  columns: 200,
  /** Marks of one `export/open`. */
  marks: 400,
} as const

/** Worked out with another implementation than either side uses (Python's hmac). */
export const FIELD_KEY_VECTORS: readonly {
  readonly cellKey: string
  readonly path: string
  readonly fieldKey: string
}[] = [
  { cellKey: 'AAECAwQFBgcICQoLDA0ODw', path: 'weight', fieldKey: 'pD_5V8DelywXz5kty94tlA' },
  { cellKey: 'AAECAwQFBgcICQoLDA0ODw', path: 'left.heat', fieldKey: '2KCPzVl0wfojw5WCzRtrbA' },
  { cellKey: '__jx6uPc1c7HwLmyq6Sdlg', path: 'box.öş_ğ', fieldKey: 'ZQg3d-kJyfDIk-pb9xLClw' },
]

/** `POST /records/:type/export`: the list as the person has it, without pages. */
export type ExportAsked = Pick<
  ListRequest,
  'view' | 'saved' | 'filter' | 'search' | 'sort' | 'columns'
>

export type ExportIds =
  | {
      readonly ok: true
      /** In the order of the list. */
      readonly ids: readonly string[]
      /** The paths of `columns`, sealed: what the file says of them where anybody can read it. */
      readonly fileMark: string
      readonly stamp: string
    }
  | {
      readonly ok: false
      readonly code: 'too_many'
      readonly count: number
      readonly max: number
    }

/** `POST /records/:type/export/rows` */
export interface ExportRowsAsked {
  readonly ids: readonly string[]
  readonly columns: readonly string[]
}

export interface ExportRow extends Omit<ReadRecord, 'version' | 'can' | 'doubts' | 'approved'> {
  /** The record, its last change and a random number, sealed; the values are of the same moment. */
  readonly mark: string
  /** Never written into the file. */
  readonly cellKey: string
}

export interface ExportRows {
  /** In the order of `ids`; a record that is gone or closed since is not there. */
  readonly rows: readonly ExportRow[]
  readonly stamp: string
}

/** `POST /records/:type/export/open` */
export interface OpenMarks {
  readonly fileMark: string
  readonly marks: readonly string[]
}

export interface OpenedMarks {
  /** In the order of the file; null: closed to the person. Empty: the mark of the file is not known. */
  readonly paths: readonly (string | null)[]
  /**
   * For each mark the key of every path, null where the person does not see the whole value on that record; null for a
   * mark that is not known, whatever the reason.
   */
  readonly rows: readonly (readonly (string | null)[] | null)[]
  /** What the uploads of this file are known by (`fileSource`); null: the mark of the file is not known. */
  readonly source: string | null
  /**
   * For each mark the places in `paths` that an upload of this file has changed since, of those the person sees; only
   * where the file was uploaded before.
   */
  readonly again?: readonly (readonly number[])[]
}
