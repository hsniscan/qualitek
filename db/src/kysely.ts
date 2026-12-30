// The query layer (decision 0011 §4): Kysely on the application's one shared pg pool. The table
// types are written by hand, only for the tables read through Kysely, from a runtime column spec;
// db/tests/kysely-types.test.ts compares that spec with the real catalog, so a migration that
// changes one of these tables fails the tests until the spec follows.
import { Kysely, PostgresDialect } from 'kysely'
import type pg from 'pg'

/** information_schema.columns.data_type of the columns below, and what pg returns for each. */
interface PgValue {
  readonly uuid: string
  readonly text: string
  readonly integer: number
  readonly boolean: boolean
  readonly 'timestamp with time zone': Date
}

export type PgDataType = keyof PgValue

export interface ColumnSpec {
  readonly type: PgDataType
  readonly nullable: boolean
}

/**
 * Every column of every table read through Kysely, as information_schema.columns describes it.
 * `account` is not here: the application role cannot read it (decision 0008); account names come
 * from app_my_accounts.
 */
export const TABLE_COLUMNS = {
  project: {
    id: { type: 'uuid', nullable: false },
    account_id: { type: 'uuid', nullable: false },
    name: { type: 'text', nullable: false },
    code: { type: 'text', nullable: true },
    timezone: { type: 'text', nullable: false },
    current_definition_id: { type: 'uuid', nullable: true },
    status: { type: 'text', nullable: false },
    trash_days: { type: 'integer', nullable: false },
    created_at: { type: 'timestamp with time zone', nullable: false },
    created_by: { type: 'uuid', nullable: false },
    deleted_at: { type: 'timestamp with time zone', nullable: true },
    deleted_by: { type: 'uuid', nullable: true },
    demo_sample: { type: 'text', nullable: true },
    demo_ready_at: { type: 'timestamp with time zone', nullable: true },
    purge_started_at: { type: 'timestamp with time zone', nullable: true },
  },
} as const satisfies Readonly<Record<string, Readonly<Record<string, ColumnSpec>>>>

type ColumnValue<C> = C extends { readonly type: infer T; readonly nullable: infer N }
  ? (T extends PgDataType ? PgValue[T] : never) | (N extends true ? null : never)
  : never

type RowOf<S> = { -readonly [K in keyof S]: ColumnValue<S[K]> }

/** The Kysely database type: one row type per table of TABLE_COLUMNS. */
export type Database = {
  -readonly [T in keyof typeof TABLE_COLUMNS]: RowOf<(typeof TABLE_COLUMNS)[T]>
}

/**
 * A Kysely instance on the shared pool. Never call `destroy()` on it: that ends the pool, which
 * the login store and the probe use too; the pool's owner closes it.
 */
export function createKysely(pool: pg.Pool): Kysely<Database> {
  return new Kysely<Database>({ dialect: new PostgresDialect({ pool }) })
}
