// `pnpm demo:records <project code>`: fills a project on this computer with a made-up weld log: three
// subcontractors, 40 drawings, 3,000 welds. The project must have the piping package and no weld yet.
// For development only: it takes the owner's account of the database, and refuses any other computer.
import { createRequire } from 'node:module'
import {
  ConfigError,
  ownerConnection,
  readAppRoleSettings,
  readOwnerSettings,
} from '../db/src/config.ts'
import { createKysely } from '../db/src/query.ts'
import { DemoRefused, fillWithDemo } from './demo/fill.ts'
import type { Owner } from './demo/fill.ts'

type Pool = Parameters<typeof createKysely>[0]
// pg belongs to the workspaces, not to the root
const pg = createRequire(new URL('../db/package.json', import.meta.url))('pg') as {
  readonly Pool: new (config: object) => Pool
}

const HERE = ['127.0.0.1', 'localhost', '::1']

async function main(): Promise<void> {
  const [code, ...more] = process.argv.slice(2)
  if (code === undefined || more.length > 0)
    throw new DemoRefused('Kullanım / usage: pnpm demo:records <proje kodu>')
  const settings = readOwnerSettings(process.env)
  if (process.env['NODE_ENV'] === 'production' || !HERE.includes(settings.host))
    throw new DemoRefused('Yalnız bu bilgisayardaki veri tabanında çalışır / local database only')
  const connection = ownerConnection(settings, settings.database)
  const ownerPool = new pg.Pool({ ...connection, max: 1 })
  const appPool = new pg.Pool({ ...connection, ...readAppRoleSettings(process.env), max: 2 })
  try {
    const owner: Owner = { query: (text, values) => ownerPool.query(text, values) }
    const { project, written } = await fillWithDemo(owner, createKysely(appPool), code, new Date())
    const counts = Object.entries(written).map(([type, n]) => `${type}: ${String(n)}`)
    process.stdout.write(`${project}: ${counts.join(', ')}\n`)
  } finally {
    await appPool.end()
    await ownerPool.end()
  }
}

main().catch((error: unknown) => {
  const isKnown = error instanceof DemoRefused || error instanceof ConfigError
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(isKnown ? `${message}\n` : `Örnek veri yazılamadı / failed: ${message}\n`)
  process.exit(1)
})
