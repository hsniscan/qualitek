// The caps of one person (0027_caps_per_person.sql, decision 0017 §8), written by the owner account
// only: the code behind `pnpm db:limits`. Null is the ordinary cap; its number is in the database.
// No message here holds a password or where the database is: a connection error of pg names the
// address, so only its code is passed on.
import { parseArgs } from 'node:util'
import pg from 'pg'
import type { ConnectionConfig } from './config.ts'

/** The most the CHECK constraints of 0027 allow (a test holds the two against each other). */
export const PERSON_LIMIT_MAX = 1000

export interface PersonLimits {
  /** Company accounts the person may create. */
  readonly accounts: number | null
  /** Projects in each account the person created. */
  readonly projects: number | null
}

export interface LimitsRequest {
  readonly email: string
  readonly limits: PersonLimits
  /** Undefined: the database of the settings. */
  readonly database: string | undefined
}

export interface LimitsPlan {
  readonly email: string
  readonly before: PersonLimits
  readonly after: PersonLimits
}

export class LimitsError extends Error {
  override readonly name = 'LimitsError'
}

export const LIMITS_USAGE = [
  'Kullanım / usage:',
  '  pnpm db:limits --email biri@example.test --accounts 50 --projects 200',
  '  pnpm db:limits --email biri@example.test --default',
  '  (--database <ad>: başka bir veri tabanı / another database)',
].join('\n')

const usageError = (reason: string): LimitsError => new LimitsError(`${reason}\n${LIMITS_USAGE}`)

function limit(flag: string, value: string | undefined): number {
  const number = value !== undefined && /^\d{1,4}$/.test(value) ? Number(value) : 0
  if (number < 1 || number > PERSON_LIMIT_MAX) {
    const range = `1-${String(PERSON_LIMIT_MAX)}`
    throw usageError(`${flag}: ${range} arası bir sayı gerekir / needs a number, ${range}`)
  }
  return number
}

interface Flags {
  readonly email?: string | undefined
  readonly accounts?: string | undefined
  readonly projects?: string | undefined
  readonly default?: boolean | undefined
  readonly database?: string | undefined
}

function readFlags(args: readonly string[]): Flags {
  let parsed
  try {
    parsed = parseArgs({
      args: [...args],
      tokens: true,
      options: {
        email: { type: 'string' },
        accounts: { type: 'string' },
        projects: { type: 'string' },
        default: { type: 'boolean' },
        database: { type: 'string' },
      },
    })
  } catch {
    throw usageError('Seçenekler anlaşılmadı / unknown or incomplete options')
  }
  // Node keeps the last of two: with two addresses that could be the wrong person.
  const names = parsed.tokens.flatMap((token) => (token.kind === 'option' ? [token.name] : []))
  if (new Set(names).size !== names.length) {
    throw usageError('Bir seçenek iki kez verildi / an option was given twice')
  }
  return parsed.values
}

/** Always both caps, or --default for both: a cap left out is never left as it was in silence. */
export function parseLimitsArgs(args: readonly string[]): LimitsRequest {
  const flags = readFlags(args)
  const email = flags.email?.trim() ?? ''
  if (email === '') throw usageError('--email gerekir / --email is needed')
  if (flags.database?.trim() === '') {
    throw usageError('--database bir ad bekler / --database needs a name')
  }
  const ordinary = flags.default === true
  if (ordinary && (flags.accounts !== undefined || flags.projects !== undefined)) {
    throw usageError('--default sayıyla birlikte verilmez / --default takes no numbers')
  }
  const limits = ordinary
    ? { accounts: null, projects: null }
    : {
        accounts: limit('--accounts', flags.accounts),
        projects: limit('--projects', flags.projects),
      }
  return { email, limits, database: flags.database }
}

const shown = (value: number | null): string =>
  value === null ? 'olağan (ordinary)' : String(value)

export function describePlan(database: string, plan: LimitsPlan): string {
  const { before, after } = plan
  return [
    `${database}: ${plan.email} için yazılacak / about to write:`,
    `  açabileceği firma hesabı / company accounts: ${shown(before.accounts)} -> ${shown(after.accounts)}`,
    `  açtığı her hesapta proje / projects in each: ${shown(before.projects)} -> ${shown(after.projects)}`,
  ].join('\n')
}

/** PostgreSQL's codes for a column that is not there: 0027 has not run. */
const UNDEFINED_COLUMN = '42703'

function withoutAddress(error: unknown): LimitsError {
  if (error instanceof LimitsError) return error
  const code = (error as { code?: unknown } | null)?.code
  if (code === UNDEFINED_COLUMN) {
    return new LimitsError('Önce göçleri uygulayın / apply the migrations first: pnpm db:migrate')
  }
  const reason = typeof code === 'string' ? code : 'bilinmeyen neden / unknown reason'
  return new LimitsError(
    `Veri tabanı işlemi tamamlanamadı / the database work did not finish (${reason})`,
  )
}

async function write(
  client: pg.Client,
  request: LimitsRequest,
  announce: (plan: LimitsPlan) => void,
): Promise<void> {
  // The lock app_account_create takes: an account being created is counted under one cap.
  const found = await client.query<PersonLimits & { id: string; email: string }>(
    `select id, email, account_cap as accounts, project_cap as projects
       from public.app_user where lower(email) = lower($1) for no key update`,
    [request.email],
  )
  const person = found.rows[0]
  if (person === undefined) {
    throw new LimitsError('Bu e-postayla kayıtlı kişi yok / nobody has this e-mail address')
  }
  announce({
    email: person.email,
    before: { accounts: person.accounts, projects: person.projects },
    after: request.limits,
  })
  await client.query(
    'update public.app_user set account_cap = $2, project_cap = $3 where id = $1',
    [person.id, request.limits.accounts, request.limits.projects],
  )
}

/** Writes both caps of the person in one transaction; `announce` hears the change before it. */
export async function setPersonLimits(
  connection: ConnectionConfig,
  request: LimitsRequest,
  announce: (plan: LimitsPlan) => void,
): Promise<void> {
  const client = new pg.Client(connection)
  try {
    await client.connect()
    await client.query('begin')
    await write(client, request, announce)
    await client.query('commit')
  } catch (error) {
    throw withoutAddress(error)
  } finally {
    // Ends an open transaction too: PostgreSQL rolls it back.
    await client.end().catch(() => undefined)
  }
}
