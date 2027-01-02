// What stands in an exported file in the place of its records (decision 0035 §4): sealed, so that
// whoever has the file reads neither an id nor a number of changes out of it. Both keys are made
// from APP_SECRET for this alone; with another secret every mark of before is unknown.
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'

/** Where a file was taken from: a mark of another project or type is not known here. */
export interface MarkPlace {
  readonly projectId: string
  readonly type: string
}
export interface Marked {
  readonly id: string
  /** Of the last change the values have in them. */
  readonly seq: bigint
}
export interface OpenedMark extends Marked {
  readonly cellKey: string
}
export interface ExportMarks {
  /** Another mark and another key every time, also of the same record. */
  readonly seal: (
    at: MarkPlace,
    record: Marked,
  ) => { readonly mark: string; readonly cellKey: string }
  /** Null: not known, whatever the reason. */
  readonly open: (at: MarkPlace, mark: string) => OpenedMark | null
  readonly sealPaths: (at: MarkPlace, paths: readonly string[]) => string
  readonly openPaths: (at: MarkPlace, fileMark: string) => readonly string[] | null
  /** What the uploads of the file are known by: short, and nothing of the file is read out of it. */
  readonly sourceOf: (fileMark: string) => string
}

const CIPHER = 'aes-256-gcm'
const SIZE = { nonce: 12, tag: 16, id: 16, seq: 8, random: 16, key: 16 } as const
const MARK_SIZE = SIZE.nonce + SIZE.id + SIZE.seq + SIZE.random + SIZE.tag
/** The length of the list would tell something of the name of a column that was taken out of the file. */
const PATHS_STEP = 1024

const keyFrom = (secret: string, use: string): Buffer =>
  Buffer.from(hkdfSync('sha256', secret, '', `qualitek export ${use} v1`, 32))

const shortMac = (key: Buffer, message: string | Buffer): string =>
  createHmac('sha256', key).update(message).digest().subarray(0, SIZE.key).toString('base64url')

/** The key of one field on one row, as the page works it out too (FIELD_KEY_VECTORS of the contract). */
export const fieldKey = (cellKey: string, path: string): string =>
  shortMac(Buffer.from(cellKey, 'base64url'), path)

/** Buffer reads past what is no base64url; here such a text is none. */
function bytesOf(text: string): Buffer | null {
  const bytes = Buffer.from(text, 'base64url')
  return bytes.toString('base64url') === text ? bytes : null
}

const idBytes = (id: string): Buffer => Buffer.from(id.replaceAll('-', ''), 'hex')
const idOf = (bytes: Buffer): string =>
  bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5')

export function exportMarks(secret: string): ExportMarks {
  const sealing = keyFrom(secret, 'mark')
  const cells = keyFrom(secret, 'cell')
  const sources = keyFrom(secret, 'source')
  const bound = (what: 'row' | 'file', { projectId, type }: MarkPlace): Buffer =>
    Buffer.from(JSON.stringify([what, projectId, type]))
  const encrypt = (bound: Buffer, content: Buffer): string => {
    const nonce = randomBytes(SIZE.nonce)
    const cipher = createCipheriv(CIPHER, sealing, nonce, { authTagLength: SIZE.tag })
    const sealed = [cipher.setAAD(bound).update(content), cipher.final()]
    return Buffer.concat([nonce, ...sealed, cipher.getAuthTag()]).toString('base64url')
  }
  const decrypt = (bound: Buffer, text: string): Buffer | null => {
    const bytes = bytesOf(text)
    if (bytes === null || bytes.length < SIZE.nonce + SIZE.tag) return null
    const nonce = bytes.subarray(0, SIZE.nonce)
    const end = bytes.length - SIZE.tag
    const decipher = createDecipheriv(CIPHER, sealing, nonce, { authTagLength: SIZE.tag })
    decipher.setAAD(bound).setAuthTag(bytes.subarray(end))
    const content = decipher.update(bytes.subarray(SIZE.nonce, end))
    try {
      return Buffer.concat([content, decipher.final()])
    } catch {
      return null
    }
  }
  return {
    seal: (at, { id, seq }) => {
      const number = Buffer.alloc(SIZE.seq)
      number.writeBigUInt64BE(seq)
      const random = randomBytes(SIZE.random)
      const mark = encrypt(bound('row', at), Buffer.concat([idBytes(id), number, random]))
      return { mark, cellKey: shortMac(cells, random) }
    },
    open: (at, mark) => {
      const content = decrypt(bound('row', at), mark)
      if (content?.length !== MARK_SIZE - SIZE.nonce - SIZE.tag) return null
      const random = SIZE.id + SIZE.seq
      return {
        id: idOf(content.subarray(0, SIZE.id)),
        seq: content.readBigUInt64BE(SIZE.id),
        cellKey: shortMac(cells, content.subarray(random)),
      }
    },
    sealPaths: (at, paths) => {
      const content = Buffer.from(JSON.stringify(paths))
      const size = Math.ceil(content.length / PATHS_STEP) * PATHS_STEP
      return encrypt(
        bound('file', at),
        Buffer.concat([content, Buffer.alloc(size - content.length, ' ')]),
      )
    },
    sourceOf: (fileMark) => shortMac(sources, fileMark),
    openPaths: (at, fileMark) => {
      const content = decrypt(bound('file', at), fileMark)
      // what is opened was sealed here, so it is the list
      return content === null ? null : (JSON.parse(content.toString()) as readonly string[])
    },
  }
}
