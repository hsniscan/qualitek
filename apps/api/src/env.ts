import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { LOG_LEVELS } from './logger.ts'

const port = z.coerce.number().int().min(1).max(65535)
const required = z.string().min(1)

/** "true"/"1" or "false"/"0"; anything else is rejected rather than guessed. */
const flag = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1')

/** An http or https origin: scheme, host and optional port; no path, query, fragment or user. */
const origin = z.string().refine(isOrigin, { error: 'http ya da https kökeni / http(s) origin' })

function isOrigin(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value
}

export const APP_SECRET_MIN_LENGTH = 32

/**
 * The APP_SECRET of .env.example: a placeholder that pnpm env:init replaces with a random value.
 * Rejected by exact match, so a copied example never runs with a secret everyone knows.
 */
export const APP_SECRET_PLACEHOLDER = 'yerel-yer-tutucu-degistirin-local-placeholder-change-me'

const appSecret = z
  .string()
  .min(APP_SECRET_MIN_LENGTH)
  .refine((value) => value !== APP_SECRET_PLACEHOLDER, {
    error:
      '.env.example yer tutucusu; pnpm env:init rastgele bir değer üretir / the .env.example ' +
      'placeholder; run pnpm env:init to generate a random value',
  })

export const envSchema = z.object({
  API_HOST: z.string().min(1).default('127.0.0.1'),
  API_PORT: port.default(4710),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  // The application's own database login. Not the Compose superuser (POSTGRES_*): a role that
  // owns no table and cannot bypass row level security (CLAUDE.md, rule 3); pnpm db:migrate
  // creates it.
  APP_DB_HOST: required,
  APP_DB_PORT: port,
  APP_DB_NAME: required,
  APP_DB_USER: required,
  APP_DB_PASSWORD: required,
  // Decision 0010. The address the browser shows: decides the session cookie's name and Secure
  // flag, and is the only Origin accepted on state-changing requests.
  APP_ORIGIN: origin,
  // HMAC key for the client-address throttle key; only the server knows it.
  APP_SECRET: appSecret,
  // Use the rightmost X-Forwarded-For entry as the client address (only behind a proxy).
  TRUST_PROXY: flag.default(false),
  // How many password hashes may run at once; 32 more wait, the rest get 503 service_busy.
  HASH_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  REGISTRATION_ENABLED: flag.default(true),
  // Most open connections the HTTP server accepts; further ones are closed at once.
  API_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(100_000).default(1000),
  // The package catalog's folder (decision 0012 §1); the repository's packages/ when not set.
  // Absolute, because the API does not start in the repository root.
  PACKAGES_DIR: z
    .string()
    .refine(isAbsolute, { error: 'mutlak bir klasör yolu / an absolute folder path' })
    .optional(),
})

export type Env = z.infer<typeof envSchema>

export type EnvResult =
  { readonly ok: true; readonly env: Env } | { readonly ok: false; readonly message: string }

/** Validates the process environment. Messages name the variable, never its value. */
export function parseEnv(source: Readonly<Record<string, string | undefined>>): EnvResult {
  const parsed = envSchema.safeParse(source, { reportInput: false })
  if (parsed.success) return { ok: true, env: parsed.data }
  const problems = parsed.error.issues.map(
    (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
  )
  return {
    ok: false,
    message: [
      'Ortam değişkenleri geçersiz / invalid environment variables:',
      ...problems,
      'Bkz. / see .env.example',
    ].join('\n'),
  }
}
