import type { CellValue } from '../import/read/contract.ts'
import { Hmac } from './hmac.ts'

// What the file says of its own cells (decision 0035 §4): thirty bits of each, under a key the file does not have. How
// the keys are made is written in the contract of the server (libs/engine, records/export/contract.ts); it stands here
// and nowhere else of the page.

const KEY_BYTES = 16
const SIGNS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
/** Letters of the digest of one cell, of six bits each. */
export const DIGEST_LENGTH = 5

const keyBytes = (key: string): Uint8Array =>
  Uint8Array.from(atob(key.replaceAll('-', '+').replaceAll('_', '/')), (one) => one.charCodeAt(0))

/**
 * What a cell is beside its value. `closed`: this person may not see it; `cut`: Excel takes no text as long as this one.
 * Neither is ever written down in the open. Of a text that was cut only that is said, and not what was left of it: it is
 * known again however short the person makes it.
 */
export type CellState = 'value' | 'closed' | 'cut'

/** Only what the reader gives back counts: a number has 15 digits, a day no hour that is midnight. */
export function saidBy(value: CellValue, state: CellState = 'value'): string {
  if (state === 'closed') return 'c'
  if (state === 'cut') return 'k'
  if (value === null) return 'e'
  if (typeof value === 'string') return `s${value}`
  if (typeof value === 'number') return `n${String(Number(value.toPrecision(15)))}`
  if (typeof value === 'boolean') return value ? 'b1' : 'b0'
  if ('date' in value) return `d${value.date}`
  if ('error' in value) return `x${value.error}`
  // The person gave the column another format: the number is the one it was.
  return `n${String(Number(value.number.toPrecision(15)))}`
}

export class RowMarks {
  readonly #row = new Hmac()
  readonly #field = new Hmac()

  setRow(cellKey: string): void {
    const key = keyBytes(cellKey)
    if (key.length !== KEY_BYTES) throw new Error('no key of a row')
    this.#row.setKey(key)
  }
  /** As the server tells it of one path. */
  fieldKey(path: string): string {
    return btoa(String.fromCharCode(...this.#row.of(path).subarray(0, KEY_BYTES)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '')
  }
  digest(path: string, said: string): string {
    this.#field.setKey(this.#row.of(path), KEY_BYTES)
    return this.#letters(said)
  }
  /** By the key of the field itself, which is all that is told when a file comes back. */
  digestBy(fieldKey: string, said: string): string {
    this.#field.setKey(keyBytes(fieldKey), KEY_BYTES)
    return this.#letters(said)
  }
  #letters(said: string): string {
    const code = this.#field.of(said)
    let bits =
      ((code[0] as number) << 24) |
      ((code[1] as number) << 16) |
      ((code[2] as number) << 8) |
      (code[3] as number)
    let letters = ''
    for (let i = 0; i < DIGEST_LENGTH; i += 1) {
      letters += SIGNS[bits >>> 26] as string
      bits <<= 6
    }
    return letters
  }
}
