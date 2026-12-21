// GET /api/packages: the packages a new project can install, in catalog order (decision 0012 §7).
// Answered from memory.
import { Hono } from 'hono'
import type { AuthStore } from '../auth/auth-store.ts'
import { requireSession, type AuthEnv } from '../auth/routes.ts'
import { cookieSettings } from '../auth/session-token.ts'
import { ok } from '../envelope.ts'
import { catalogPackage, type PackageCatalog } from './catalog.ts'

export interface PackageRouteContext {
  readonly sessions: AuthStore
  readonly appOrigin: string
}

export function packageRoutes(
  catalog: PackageCatalog,
  context: PackageRouteContext,
): Hono<AuthEnv> {
  const app = new Hono<AuthEnv>()
  const packages = catalog.order.map((id) => {
    const { version, kind, label, requires } = catalogPackage(catalog, id)
    return { id, version, kind, label, requires }
  })
  app.get(
    '/api/packages',
    requireSession(context.sessions, cookieSettings(context.appOrigin)),
    (c) => c.json(ok({ packages })),
  )
  return app
}
