// Reading what the people functions of the database return (decision 0013 §9). Every row goes
// through a schema; one that does not fit is a broken agreement between this API and the database:
// the request answers 500 and the log names the function and the column, never a value.
import { z } from 'zod'

/**
 * `fn` and `what` are written by this code (a function's name; a column of our own schema, a number
 * of rows), so app.onError may log both. Never put a value from a row in them: rows carry
 * addresses and names.
 */
export class DatabaseContractError extends Error {
  override readonly name = 'DatabaseContractError'
  readonly fn: string
  readonly what: string
  constructor(fn: string, what: string) {
    super(`${fn} returned ${what}`)
    this.fn = fn
    this.what = what
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const uuid = z.string().regex(UUID)
/** A timestamptz as the ISO 8601 text the answers carry. */
export const time = z.date().transform((value) => value.toISOString())
/** A label from a definition: text per language code. */
export const label = z.record(z.string(), z.string())
export const count = z.number().int().min(0)

/** One row against its schema; the first broken column is named, without its value. */
export function readRow<T>(fn: string, schema: z.ZodType<T>, row: unknown): T {
  const parsed = schema.safeParse(row, { reportInput: false })
  if (parsed.success) return parsed.data
  const column = parsed.error.issues[0]?.path[0]
  throw new DatabaseContractError(
    fn,
    `a malformed ${column === undefined ? 'row' : String(column)}`,
  )
}

export const readRows = <T>(
  fn: string,
  schema: z.ZodType<T>,
  rows: readonly unknown[],
): readonly T[] => rows.map((row) => readRow(fn, schema, row))

/** The one row a function always returns, or the one row looked up by its id. */
export function onlyRow(fn: string, rows: readonly unknown[]): unknown {
  if (rows.length !== 1) throw new DatabaseContractError(fn, `${String(rows.length)} rows`)
  return rows[0]
}
