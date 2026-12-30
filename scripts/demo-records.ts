// `pnpm demo:records <project code> --yes`: fills a project on this computer with the made-up weld log
// of packages/_samples/: three subcontractors, 40 drawings, 3,000 welds. The project must have the piping
// package and no weld yet. Without --yes it only says which project and company account that is.
// For development only: it takes the owner's account of the database, and refuses any other computer.
import { createRequire } from 'node:module'
import { readSample } from '../apps/api/src/demo/sample.ts'
import { loadCatalog } from '../apps/api/src/packages/catalog.ts'
import {
  ConfigError,
  ownerConnection,
  readAppRoleSettings,
  readOwnerSettings,
} from '../db/src/config.ts'
import { createKysely } from '../db/src/query.ts'
import { fillWithDemo } from './demo/fill.ts'
import type { Owner } from './demo/fill.ts'
import { demoOptions, DemoRefused } from './demo/options.ts'

type Pool = Parameters<typeof createKysely>[0]
// pg belongs to the workspaces, not to the root
const pg = createRequire(new URL('../db/package.json', import.meta.url))('pg') as {
  readonly Pool: new (config: object) => Pool
}

async function main(): Promise<void> {
  const settings = readOwnerSettings(process.env)
  const place = { nodeEnv: process.env['NODE_ENV'], host: settings.host }
  const options = demoOptions(process.argv.slice(2), place)
  const sample = readSample(loadCatalog())
  if (sample === null) throw new DemoRefused('Örnek veri yok / there is no sample')
  const connection = ownerConnection(settings, settings.database)
  const ownerPool = new pg.Pool({ ...connection, max: 1 })
  const appPool = new pg.Pool({ ...connection, ...readAppRoleSettings(process.env), max: 2 })
  try {
    const owner: Owner = { query: (text, values) => ownerPool.query(text, values) }
    const { project, written } = await fillWithDemo(owner, createKysely(appPool), options, sample)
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
