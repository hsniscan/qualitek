// The throttle key of the client a request came from (decision 0010 §6), shared by the login and
// the invitation routes: both count in the same table, so both must see the same address.
import { getConnInfo } from '@hono/node-server/conninfo'
import type { Context } from 'hono'
import { addressKey, pickClientAddress } from './client-address.ts'

export interface IpKeyDeps {
  /** APP_SECRET: the HMAC key of the address throttle key. */
  readonly secret: string
  readonly trustProxy: boolean
  /** The socket peer's address; by default from @hono/node-server's connection info. */
  readonly peerAddress?: (c: Context) => string | undefined
}

const nodePeerAddress = (c: Context): string | undefined => {
  try {
    return getConnInfo(c).remote.address
  } catch {
    return undefined // not running on @hono/node-server (e.g. app.request in a test)
  }
}

/** Reads the p_ip_key the database functions receive from a request. */
export const ipKeyReader = (deps: IpKeyDeps): ((c: Context) => Buffer) => {
  const peerAddress = deps.peerAddress ?? nodePeerAddress
  return (c) =>
    addressKey(
      deps.secret,
      pickClientAddress(peerAddress(c), c.req.header('x-forwarded-for'), deps.trustProxy),
    )
}
