// What a project route reads from its address besides the project id (decision 0014 §11): the other
// parts of the path and the query. Checked like a body, before the scope opens.
import type { Context } from 'hono'

export interface RawParams {
  /** Every `:name` of the route's own path, decoded; the project id is not among them. */
  readonly path: Readonly<Record<string, string>>
  /** Every value of every name in the query, in the order they were sent. */
  readonly query: Readonly<Record<string, readonly string[]>>
}

export const hasPathParams = (path: string): boolean => path.includes('/:')

/** Without prototypes, so a name such as `constructor` is only there when it was sent. */
export function rawParams(c: Context): RawParams {
  const path = Object.entries(c.req.param() as Record<string, string>).filter(
    ([name]) => name !== 'projectId',
  )
  const bare = <T>(entries: Iterable<readonly [string, T]>): Readonly<Record<string, T>> =>
    Object.assign(Object.create(null) as Record<string, T>, Object.fromEntries(entries))
  const query = Object.entries(c.req.queries()).map(
    ([name, values = []]) => [name, values] as const,
  )
  return { path: bare(path), query: bare(query) }
}
