import { createKysely, runInProjectScope } from '@qualitek/db/query'
import { createApp } from './app.ts'
import { createPgAuthStore } from './auth/auth-store.ts'
import { argon2idHasher, createPasswords } from './auth/password.ts'
import { createDatabase } from './database.ts'
import { dbErrorContext } from './db-error.ts'
import { createPgPurgeStep, startDemoPurge } from './demo/purge.ts'
import { parseEnv } from './env.ts'
import { createLogger } from './logger.ts'
import { preparePackages } from './packages/setup.ts'
import { createPgPeopleStore } from './people/people-store.ts'
import { createPgProjectStore } from './projects/project-store.ts'
import { DEFAULT_SERVER_LIMITS, startServer, type StartedServer } from './server.ts'
import { prepareStartup } from './startup.ts'

const PROBE_TIMEOUT_MS = 2500

async function main(): Promise<void> {
  const envResult = parseEnv(process.env)
  if (!envResult.ok) {
    process.stderr.write(`${envResult.message}\n`)
    process.exit(1)
  }
  const { env } = envResult
  const logger = createLogger({ level: env.LOG_LEVEL })

  const startup = await prepareStartup(env, argon2idHasher)
  if (!startup.ok) {
    process.stderr.write(`${startup.message}\n`)
    process.exit(1)
  }
  for (const warning of startup.warnings) logger.warn(warning)

  // Read, checked against the lock file, composed and validated before the API listens.
  const packages = preparePackages(env.PACKAGES_DIR)
  if (!packages.ok) {
    process.stderr.write(`${packages.message}\n`)
    process.exit(1)
  }
  logger.info('package catalog ready', {
    sets: packages.checked,
    sample: packages.sample?.mark ?? null,
  })

  // The one shared pool (decision 0010 §10), injected into everything that reads the database.
  const database = createDatabase(
    {
      host: env.APP_DB_HOST,
      port: env.APP_DB_PORT,
      user: env.APP_DB_USER,
      password: env.APP_DB_PASSWORD,
      database: env.APP_DB_NAME,
    },
    logger,
  )
  // Never destroyed: database.close() ends the pool it runs on.
  const kysely = createKysely(database.pool)
  const app = createApp({
    probe: database.probe,
    probeTimeoutMs: PROBE_TIMEOUT_MS,
    logger,
    now: () => new Date(),
    auth: {
      store: createPgAuthStore(database.pool),
      passwords: createPasswords({ hasher: argon2idHasher, concurrency: env.HASH_CONCURRENCY }),
      appOrigin: env.APP_ORIGIN,
      secret: env.APP_SECRET,
      trustProxy: env.TRUST_PROXY,
      registrationEnabled: env.REGISTRATION_ENABLED,
    },
    projects: {
      store: createPgProjectStore(database.pool),
      sample: packages.sample,
      runScope: (request, fn) =>
        runInProjectScope(kysely, request, fn, {
          // Every write locks in one order (decision 0019 §4): two that wait for each other are a mistake.
          onRestart: (reason) => {
            if (reason === 'deadlock') logger.error('two writes waited for each other')
          },
        }),
    },
    people: createPgPeopleStore(database.pool),
    packages: packages.deps,
  })

  let started: StartedServer
  try {
    started = await startServer(app, {
      hostname: env.API_HOST,
      port: env.API_PORT,
      limits: { ...DEFAULT_SERVER_LIMITS, maxConnections: env.API_MAX_CONNECTIONS },
    })
  } catch (error) {
    logger.error('api server error', dbErrorContext(error))
    process.exit(1)
  }
  const { server, address } = started
  logger.info('api listening', { host: address.address, port: address.port })
  server.on('error', (error: Error) => {
    logger.error('api server error', dbErrorContext(error))
    process.exit(1)
  })

  const stopDemoPurge = startDemoPurge(createPgPurgeStep(database.pool), logger)

  const shutdown = (signal: string): void => {
    logger.info('api shutting down', { signal })
    stopDemoPurge()
    server.close()
    database.close().then(
      () => process.exit(0),
      () => process.exit(1),
    )
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}

void main()
