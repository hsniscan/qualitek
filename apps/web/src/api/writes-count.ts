import type { ApiClient } from './api-client.ts'

/** Questions that are too long for an address. Whatever else is no GET counts as a write. */
const ASKS = /\/(query|count|options|export|export\/rows|texts\/bind\/check|proposals\/list)$/

/** The client, and how often it has been sent to write; a write counts when it goes and again when it has ended. */
export function countingWrites(client: ApiClient): {
  readonly api: ApiClient
  readonly writes: () => number
} {
  let writes = 0
  return {
    writes: () => writes,
    api: {
      ...client,
      request: async (...asked) => {
        const [method, path] = asked
        if (method === 'GET' || ASKS.test(path)) return client.request(...asked)
        writes += 1
        try {
          return await client.request(...asked)
        } finally {
          writes += 1
        }
      },
    },
  }
}
