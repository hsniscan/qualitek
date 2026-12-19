import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { createPgProbe } from './db-probe.ts'
import { parseEnv } from './env.ts'
import { createLogger } from './logger.ts'

const PROBE_TIMEOUT_MS = 2500

function main(): void {
  const envResult = parseEnv(process.env)
  if (!envResult.ok) {
    process.stderr.write(`${envResult.message}\n`)
    process.exit(1)
  }
  const { env } = envResult
  const logger = createLogger({ level: env.LOG_LEVEL })

  const database = createPgProbe(
    {
      host: env.APP_DB_HOST,
      port: env.APP_DB_PORT,
      user: env.APP_DB_USER,
      password: env.APP_DB_PASSWORD,
      database: env.APP_DB_NAME,
    },
    logger,
  )
  const app = createApp({
    probe: database.probe,
    probeTimeoutMs: PROBE_TIMEOUT_MS,
    logger,
    now: () => new Date(),
  })

  const server = serve({ fetch: app.fetch, hostname: env.API_HOST, port: env.API_PORT }, (info) => {
    logger.info('api listening', { host: info.address, port: info.port })
  })
  server.on('error', (error: Error) => {
    logger.error('api server error', { error: error.message })
    process.exit(1)
  })

  const shutdown = (signal: string): void => {
    logger.info('api shutting down', { signal })
    server.close()
    database.close().then(
      () => process.exit(0),
      () => process.exit(1),
    )
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}

main()
