import { z } from 'zod'
import { LOG_LEVELS } from './logger.ts'

const port = z.coerce.number().int().min(1).max(65535)
const required = z.string().min(1)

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
