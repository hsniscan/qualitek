import { Hono } from 'hono'
import { fail, ok } from './envelope.ts'
import { checkHealth, type HealthDeps } from './health.ts'

export type AppDeps = HealthDeps

export function createApp(deps: AppDeps): Hono {
  const app = new Hono()

  app.get('/api/health', async (c) => c.json(ok(await checkHealth(deps))))

  app.notFound((c) => c.json(fail('not_found'), 404))

  app.onError((error, c) => {
    deps.logger.error('unhandled request error', {
      path: c.req.path,
      error: error.message,
    })
    return c.json(fail('internal_error'), 500)
  })

  return app
}
