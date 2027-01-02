// How long the body of a request of an upload may be (decision 0034, contract §5): the guard alone, before there are
// routes behind it.
import { Hono } from 'hono'
import { expect, it } from 'vitest'
import {
  API_BODY_LIMIT_BYTES,
  apiBodyLimit,
  IMPORT_BODY_LIMIT_BYTES,
  MAPPING_BODY_LIMIT_BYTES,
  OPTIONS_BODY_LIMIT_BYTES,
  RECORD_BATCH_BODY_LIMIT_BYTES,
  RECORD_BODY_LIMIT_BYTES,
} from '../guards.ts'
import { BodyTooLargeError } from '../request-body.ts'

const PROJECT = '/api/projects/p'
const app = new Hono()
app.use('/api/*', apiBodyLimit())
app.post('/api/*', async (c) => c.json({ length: (await c.req.text()).length }))
app.onError((error, c) => c.text('', error instanceof BodyTooLargeError ? 413 : 500))

const sent = async (path: string, length: number, isMeasured: boolean): Promise<number> => {
  const body = new TextEncoder().encode('x'.repeat(length))
  const headers = isMeasured ? {} : { 'content-length': String(length) }
  const stream = new Blob([body]).stream()
  const request = new Request(`http://test${PROJECT}${path}`, {
    ...{ method: 'POST', headers, body: stream, duplex: 'half' },
  })
  return (await app.fetch(request)).status
}

it.each([
  ['a chunk', '/imports/r/chunks/3', IMPORT_BODY_LIMIT_BYTES],
  ['rows to compare', '/records/thing/import/compare', IMPORT_BODY_LIMIT_BYTES],
  ['what is to be opened', '/records/thing/import/opens', IMPORT_BODY_LIMIT_BYTES],
  ['a mapping', '/records/thing/import/mappings/m', MAPPING_BODY_LIMIT_BYTES],
  ['texts to link', '/records/thing/texts/bind', RECORD_BATCH_BODY_LIMIT_BYTES],
  ['a text to ask about', '/records/thing/texts/bind/check', RECORD_BODY_LIMIT_BYTES],
  ['values to accept', '/records/thing/proposals/accept', RECORD_BATCH_BODY_LIMIT_BYTES],
  ['values to reject', '/records/thing/proposals/reject', RECORD_BATCH_BODY_LIMIT_BYTES],
  ['values to read', '/records/thing/proposals/list', RECORD_BODY_LIMIT_BYTES],
  ['thirty columns', '/views/v/columns/many', OPTIONS_BODY_LIMIT_BYTES],
  ['an undoing', '/imports/r/undo', API_BODY_LIMIT_BYTES],
  ['an upload that stops', '/imports/r/stop', API_BODY_LIMIT_BYTES],
])('%s: has room to its limit, and no further', async (_name, path, limit) => {
  for (const isMeasured of [true, false]) {
    expect(await sent(path, limit, isMeasured)).toBe(200)
    expect(await sent(path, limit + 1, isMeasured)).toBe(413)
  }
})
