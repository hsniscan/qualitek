import { z } from 'zod/mini'
import { LOCALES } from '../messages.ts'
import type { ApiClient, RequestOptions } from './api-client.ts'
import type { ApiResult } from './contract.ts'

const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  locale: z.enum(LOCALES),
})
const userDataSchema = z.object({ user: userSchema })
const optionsSchema = z.object({ registrationEnabled: z.boolean() })

export type AuthUser = z.infer<typeof userSchema>
export type AuthOptions = z.infer<typeof optionsSchema>

export interface LoginRequest {
  readonly email: string
  readonly password: string
}

export interface RegisterRequest extends LoginRequest {
  readonly displayName: string
  readonly locale: AuthUser['locale']
}

export interface AuthClient {
  options(): Promise<ApiResult<AuthOptions>>
  me(options?: RequestOptions): Promise<ApiResult<AuthUser>>
  login(input: LoginRequest): Promise<ApiResult<AuthUser>>
  register(input: RegisterRequest): Promise<ApiResult<AuthUser>>
  logout(): Promise<ApiResult<null>>
  onUnauthenticated(listener: () => void): () => void
}

const userOf = (result: ApiResult<{ user: AuthUser }>): ApiResult<AuthUser> =>
  result.ok ? { ok: true, data: result.data.user } : result

export function createAuthClient(api: ApiClient): AuthClient {
  return {
    options: () => api.request('GET', '/api/auth/options', optionsSchema),
    me: async (options) =>
      userOf(await api.request('GET', '/api/auth/me', userDataSchema, undefined, options)),
    login: async (input) =>
      userOf(await api.request('POST', '/api/auth/login', userDataSchema, input)),
    register: async (input) =>
      userOf(await api.request('POST', '/api/auth/register', userDataSchema, input)),
    logout: () => api.request('POST', '/api/auth/logout', z.null(), {}),
    onUnauthenticated: (listener) => api.onUnauthenticated(listener),
  }
}
