import type { ApiResult } from './contract.ts'

/** The one part of a successful answer the caller wants; a failure passes through. */
export function pick<T, K extends keyof T>(result: ApiResult<T>, key: K): ApiResult<T[K]> {
  return result.ok ? { ok: true, data: result.data[key] } : result
}
