// `pnpm db:migrate`: applies db/migrations to the database, as the owner account (POSTGRES_*),
// after creating or updating the application role (APP_DB_USER, APP_DB_PASSWORD).
// Another database: `pnpm db:migrate --database <name>` or MIGRATE_DB_NAME=<name>.
// Rules: db/migrations/README.md. Exit code 0 also when there is nothing to apply.
import {
  ConfigError,
  ownerConnection,
  readAppRoleSettings,
  readOwnerSettings,
} from '../db/src/config.ts'
import { MigrationError, migrate } from '../db/src/migrator.ts'

function targetDatabase(args: readonly string[], fallback: string): string {
  const flag = args.indexOf('--database')
  if (flag !== -1) {
    const value = args[flag + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new ConfigError('--database bir ad bekler / --database needs a name')
    }
    return value
  }
  const fromEnv = process.env['MIGRATE_DB_NAME']?.trim()
  return fromEnv === undefined || fromEnv === '' ? fallback : fromEnv
}

async function main(): Promise<void> {
  const owner = readOwnerSettings(process.env)
  const app = readAppRoleSettings(process.env)
  const database = targetDatabase(process.argv.slice(2), owner.database)
  const result = await migrate({ owner: ownerConnection(owner, database), app })
  if (result.applied.length === 0) {
    process.stdout.write(
      `${database}: uygulanacak göç yok (${String(result.alreadyApplied)} uygulanmış) / nothing to apply\n`,
    )
    return
  }
  for (const name of result.applied)
    process.stdout.write(`${database}: uygulandı / applied ${name}\n`)
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError || error instanceof MigrationError) {
    process.stderr.write(`${error.message}\n`)
  } else {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`Göç çalıştırılamadı / migration failed: ${message}\n`)
  }
  process.exit(1)
})
