// A ScopedDb whose answers a unit test writes: Kysely on a fake pool, so the real SQL is built and
// only the database is missing. For outcomes a real database cannot be brought to give.
import { createKysely, type ScopedDb } from '@qualitek/db/query'
import type pg from 'pg'

export interface ScriptedAnswer {
  /** The first answer whose pattern matches the statement's text is given. */
  readonly when: RegExp
  readonly rows?: readonly object[]
  readonly rowCount?: number
}

export interface ScriptedDb {
  readonly tx: ScopedDb
  /** Every statement that ran, with its runs of spaces and line breaks made one space. */
  readonly statements: string[]
  /** The parameters of each statement, in the same order. */
  readonly parameters: (readonly unknown[])[]
}

export function scriptedDb(answers: readonly ScriptedAnswer[]): ScriptedDb {
  const statements: string[] = []
  const parameters: (readonly unknown[])[] = []
  const query = (
    config: string | { readonly text: string },
    values: readonly unknown[] = [],
  ): Promise<unknown> => {
    const text = (typeof config === 'string' ? config : config.text).replace(/\s+/g, ' ').trim()
    statements.push(text)
    parameters.push(values)
    const answer = answers.find((a) => a.when.test(text))
    if (answer === undefined) return Promise.reject(new Error(`unexpected statement: ${text}`))
    const rows = answer.rows ?? []
    return Promise.resolve({
      command: text.split(' ')[0]?.toUpperCase(),
      rows,
      rowCount: answer.rowCount ?? rows.length,
    })
  }
  const client = { query, release: () => undefined }
  const pool = { connect: () => Promise.resolve(client) } as unknown as pg.Pool
  return { tx: createKysely(pool) as unknown as ScopedDb, statements, parameters }
}
