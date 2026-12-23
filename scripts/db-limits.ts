// `pnpm db:limits`: writes how many company accounts one person may create and how many projects
// each of those accounts may hold, or puts both back to the ordinary caps (decision 0017 §8). As
// the owner account (POSTGRES_*): the application can neither read nor write them.
//   pnpm db:limits --email biri@example.test --accounts 50 --projects 200
//   pnpm db:limits --email biri@example.test --default
// Another database: `--database <name>`. It says what it will write, then writes it.
import { ConfigError, ownerConnection, readOwnerSettings } from '../db/src/config.ts'
import {
  LimitsError,
  describePlan,
  parseLimitsArgs,
  setPersonLimits,
} from '../db/src/person-limits.ts'

async function main(): Promise<void> {
  const request = parseLimitsArgs(process.argv.slice(2))
  const owner = readOwnerSettings(process.env)
  const database = request.database ?? owner.database
  await setPersonLimits(ownerConnection(owner, database), request, (plan) => {
    process.stdout.write(`${describePlan(database, plan)}\n`)
  })
  process.stdout.write('Yazıldı / written\n')
}

main().catch((error: unknown) => {
  const known = error instanceof ConfigError || error instanceof LimitsError
  // Anything else could hold a connection address: only its kind is said.
  const message = known ? error.message : 'Beklenmeyen hata / unexpected error'
  process.stderr.write(`${message}\n`)
  process.exit(1)
})
