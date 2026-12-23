/** What `pnpm demo:records` is asked for, and where it may work at all. */
export class DemoRefused extends Error {
  override readonly name = 'DemoRefused'
}

export interface DemoOptions {
  /** The code of the project, or its id. */
  readonly code: string
  /** Said with --yes: the person has seen which project it is. */
  readonly confirmed: boolean
}

/** What of a computer says that this is not a server people work on. */
export interface Place {
  readonly nodeEnv: string | undefined
  /** Of the database. */
  readonly host: string
}

const HERE: readonly string[] = ['127.0.0.1', 'localhost', '::1']
const YES = '--yes'

export function demoOptions(args: readonly string[], { nodeEnv, host }: Place): DemoOptions {
  const [code, ...more] = args.filter((one) => one !== YES)
  if (code === undefined || code.startsWith('-') || more.length > 0)
    throw new DemoRefused('Kullanım / usage: pnpm demo:records <proje kodu> [--yes]')
  if (nodeEnv === 'production' || !HERE.includes(host))
    throw new DemoRefused('Yalnız bu bilgisayardaki veri tabanında çalışır / local database only')
  return { code, confirmed: args.includes(YES) }
}
