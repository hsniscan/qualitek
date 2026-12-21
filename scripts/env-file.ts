// The .env file logic of ensure-env.ts, kept pure so it can be tested: copying .env.example and
// appending the keys an older .env lacks. Existing lines are never changed or removed.
import { randomBytes } from 'node:crypto'
import { parseEnv } from 'node:util'

/** The key whose example value is a placeholder: a fresh random value is written instead. */
export const GENERATED_KEY = 'APP_SECRET'

/** 48 random bytes, base64url (64 characters). */
export const newSecret = (): string => randomBytes(48).toString('base64url')

const KEY_LINE = /^([A-Za-z_][A-Za-z0-9_]*)=.*$/

/** The example's KEY=value lines, in order, with the generated key's value replaced. */
function exampleLines(exampleText: string, secret: string): readonly (readonly [string, string])[] {
  return exampleText.split(/\r?\n/).flatMap((line) => {
    const key = KEY_LINE.exec(line)?.[1]
    if (key === undefined) return []
    return [[key, key === GENERATED_KEY ? `${key}=${secret}` : line] as const]
  })
}

/** A new .env: the example as it is, with a generated secret instead of the placeholder. */
export function envFromExample(exampleText: string, secret: string): string {
  const pattern = new RegExp(`^${GENERATED_KEY}=.*$`, 'm')
  return exampleText.replace(pattern, `${GENERATED_KEY}=${secret}`)
}

export interface AppendResult {
  readonly text: string
  /** Names of the keys appended, in the example's order. */
  readonly added: readonly string[]
}

/** Appends every key of the example that the existing .env does not define (even as empty). */
export function appendMissingKeys(
  envText: string,
  exampleText: string,
  secret: string,
): AppendResult {
  const present = new Set(Object.keys(parseEnv(envText)))
  const missing = exampleLines(exampleText, secret).filter(([key]) => !present.has(key))
  if (missing.length === 0) return { text: envText, added: [] }
  const separator = envText === '' || envText.endsWith('\n') ? '' : '\n'
  const block = [
    '',
    '# pnpm env:init tarafından .env.example dosyasından eklendi; açıklamalar orada.',
    '# Added from .env.example by pnpm env:init; see that file for the comments.',
    ...missing.map(([, line]) => line),
    '',
  ].join('\n')
  return { text: envText + separator + block, added: missing.map(([key]) => key) }
}
