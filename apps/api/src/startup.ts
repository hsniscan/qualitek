// Checks done once before the API listens (decision 0010 §2, §4).
import type { Argon2Hasher } from './auth/password.ts'
import { selfTest } from './auth/password.ts'
import type { Env } from './env.ts'

export type StartupResult =
  | { readonly ok: true; readonly warnings: readonly string[] }
  | { readonly ok: false; readonly message: string }

export const HTTP_ORIGIN_WARNING =
  'APP_ORIGIN https değil: oturum çerezi Secure olmadan gönderilir ve parola ağda şifresiz geçer; ' +
  'yalnız yerel geliştirme için uygundur. / APP_ORIGIN is not https: the session cookie is sent ' +
  'without Secure and passwords cross the network unencrypted; fit for local development only.'

/** Runs the argon2id self-test and collects warnings about the settings. */
export async function prepareStartup(
  env: Pick<Env, 'APP_ORIGIN'>,
  hasher: Argon2Hasher,
): Promise<StartupResult> {
  try {
    await selfTest(hasher)
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
  return { ok: true, warnings: env.APP_ORIGIN.startsWith('https:') ? [] : [HTTP_ORIGIN_WARNING] }
}
