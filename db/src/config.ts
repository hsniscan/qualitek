// Database connection settings read from the environment (.env, see .env.example).
// Messages name the variable, never its value.

export interface ConnectionConfig {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
  readonly database: string
}

/** The owner account (POSTGRES_*): owns the tables, used only by the migration runner. */
export interface OwnerSettings {
  readonly host: string
  readonly port: number
  readonly user: string
  readonly password: string
  readonly database: string
}

/** The application's login role (APP_DB_*): never owns a table. */
export interface AppRoleSettings {
  readonly user: string
  readonly password: string
}

export type Env = Readonly<Record<string, string | undefined>>

export const DEFAULT_HOST = '127.0.0.1'
export const DEFAULT_PORT = 54320

export class ConfigError extends Error {
  override readonly name = 'ConfigError'
}

function required(env: Env, name: string): string {
  const value = env[name]
  if (value === undefined || value.trim() === '') {
    throw new ConfigError(`${name} tanımlı değil / ${name} is not set (bkz. .env.example)`)
  }
  return value
}

function port(env: Env, name: string, fallback: number): number {
  const raw = env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new ConfigError(`${name} geçerli bir kapı değil / ${name} is not a valid port`)
  }
  return value
}

export function readOwnerSettings(env: Env): OwnerSettings {
  return {
    host: env['POSTGRES_HOST']?.trim() || DEFAULT_HOST,
    port: port(env, 'POSTGRES_PORT', DEFAULT_PORT),
    user: required(env, 'POSTGRES_USER'),
    password: required(env, 'POSTGRES_PASSWORD'),
    database: required(env, 'POSTGRES_DB'),
  }
}

export function readAppRoleSettings(env: Env): AppRoleSettings {
  return { user: required(env, 'APP_DB_USER'), password: required(env, 'APP_DB_PASSWORD') }
}

export function ownerConnection(owner: OwnerSettings, database: string): ConnectionConfig {
  return { ...owner, database }
}
