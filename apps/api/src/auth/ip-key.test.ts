// The one place that turns a request into its throttle key. That login and registration use it is
// tested in routes.test.ts, the invitation routes in people/invitation-routes.test.ts.
import { Hono } from 'hono'
import { describe, expect, it } from 'vitest'
import { addressKey } from './client-address.ts'
import { ipKeyReader, type IpKeyDeps } from './ip-key.ts'

const SECRET = 'test-secret-for-hmac-0123456789-abcdefgh'
const PEER = '203.0.113.10'
const FORWARDED = '192.0.2.1, 198.51.100.7'

async function keyOf(deps: Partial<IpKeyDeps>, env?: object): Promise<string> {
  const read = ipKeyReader({ secret: SECRET, trustProxy: false, ...deps })
  const app = new Hono()
  app.get('/', (c) => c.text(read(c).toString('hex')))
  const res = await app.request('/', { headers: { 'x-forwarded-for': FORWARDED } }, env)
  return res.text()
}
const hex = (address: string): string => addressKey(SECRET, address).toString('hex')
const node = { incoming: { socket: { remoteAddress: PEER } } }

describe('ipKeyReader', () => {
  it('uses the socket peer; the forwarded header only behind a trusted proxy, its last entry', async () => {
    expect(await keyOf({}, node)).toBe(hex(PEER))
    expect(await keyOf({ trustProxy: true }, node)).toBe(hex('198.51.100.7'))
    expect(await keyOf({ peerAddress: () => '192.0.2.9' }, node)).toBe(hex('192.0.2.9'))
  })

  it('without connection information the key is that of "unknown"', async () => {
    expect(await keyOf({})).toBe(hex('unknown'))
  })
})
