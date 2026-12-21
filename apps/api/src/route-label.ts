// What a log line may say about where a request went: the pattern of the route that matched
// (`/api/auth/login`), never the raw path or query, which the client chooses and could fill with
// anything (decision 0010 §9).
import type { Context } from 'hono'
import { matchedRoutes } from 'hono/route'

/** Logged for a request that matched no route (a 404, or a guard that answered first). */
export const UNMATCHED_ROUTE = 'unmatched'

/**
 * The path pattern of the handler route that matched the request, or `unmatched`. Middleware
 * registered with `use` (method ALL) is skipped: its pattern (`/api/*`) says nothing.
 */
export function routeOf(c: Context): string {
  let routes: readonly { readonly method: string; readonly path: string }[]
  try {
    routes = matchedRoutes(c)
  } catch {
    return UNMATCHED_ROUTE
  }
  const handler = routes.findLast((route) => route.method !== 'ALL')
  return handler?.path ?? UNMATCHED_ROUTE
}
