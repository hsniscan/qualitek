// Request guards for /api (decision 0010 §5). There is no CORS middleware anywhere: the browser
// app is served from APP_ORIGIN and calls the API on the same origin.
import { IMPORT_LIMITS } from '@qualitek/engine'
import type { MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { fail } from './envelope.ts'
import { BodyTooLargeError } from './request-body.ts'
import type { Logger } from './logger.ts'
import { routeOf } from './route-label.ts'

/** Requests that change state; each must prove it comes from APP_ORIGIN. */
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Largest request body on /api/* (decision 0011 §6; /api/auth/* only until İş 3b). */
export const API_BODY_LIMIT_BYTES = 8 * 1024
/**
 * Largest body of a change of the roles (decision 0014 §15). It carries everything a role gives, field
 * lists included: a role that names the fields it sees is about 8 KiB for the packages of today, and
 * with the other lists three times that. With the usual limit such a role could be made by copying and
 * never be changed again.
 */
export const ROLE_CHANGE_BODY_LIMIT_BYTES = 64 * 1024
/**
 * Largest body of a request about records (decision 0019 §1), and of one that writes many of them. What
 * is in it is counted again before any of it is worked on (LIMITS of the engine).
 */
export const RECORD_BODY_LIMIT_BYTES = 64 * 1024
export const RECORD_BATCH_BODY_LIMIT_BYTES = 2 * 1024 * 1024
/** Largest body of a request that turns the texts of a thousand cells into records, each with the rest of its row. */
export const RECORD_OPTIONS_BODY_LIMIT_BYTES = 256 * 1024
/** Largest body of a person's own arrangement of a table: that, and who sends it (decision 0021 §2). */
export const ARRANGEMENT_BODY_LIMIT_BYTES = 20 * 1024
/**
 * Largest body of the arrangement of a card for everybody (decision 0032, 7c): it names the whole card, 400 names and a
 * hundred boxes with theirs. With the usual limit the card of a long type could never be saved.
 */
export const CARD_LAYOUT_BODY_LIMIT_BYTES = 64 * 1024
/**
 * Largest body of a change of the options of a list (decision 0031, 6b-4): two hundred of them, each with a new name of
 * sixty letters. With the usual limit forty new names of areas could not be saved at once.
 * The same of thirty columns at once (decision 0036 §4): those with a list of their own are few among them.
 */
export const OPTIONS_BODY_LIMIT_BYTES = 128 * 1024
/**
 * Largest body of a chunk of an upload and of the rows that are compared before (decision 0034 §8): as of a request that
 * writes many records.
 */
export const IMPORT_BODY_LIMIT_BYTES = IMPORT_LIMITS.chunk.bytes
/** Largest body of a mapping that is kept (decision 0034 §6): the document, 256 KiB, and what is said beside it. */
export const MAPPING_BODY_LIMIT_BYTES = 300 * 1024
const IMPORT_CHUNK_PATH = /^\/api\/projects\/[^/]+\/imports\/[^/]+\/chunks\/[^/]+$/
const IMPORT_ASK_PATH = /^\/api\/projects\/[^/]+\/records\/[^/]+\/import\/(?:compare|opens)$/
const MAPPING_PATH = /^\/api\/projects\/[^/]+\/records\/[^/]+\/import\/mappings\/[^/]+$/
const RECORD_PATH = /^\/api\/projects\/[^/]+\/records\//
const RECORD_SEARCH_PATH = /^\/api\/projects\/[^/]+\/record-search$/
const RECORD_BATCH_PATH =
  /^\/api\/projects\/[^/]+\/records\/[^/]+\/(?:batch|texts\/bind|proposals\/(?:accept|reject))$/
const RECORD_OPTIONS_PATH = /^\/api\/projects\/[^/]+\/records\/[^/]+\/options$/
const ARRANGEMENT_PATH = /^\/api\/projects\/[^/]+\/views\/[^/]+\/arrangement$/
const CARD_LAYOUT_PATH = /^\/api\/projects\/[^/]+\/cards\/[^/]+\/layout$/
const OPTIONS_PATH = /^\/api\/projects\/[^/]+\/views\/[^/]+\/columns\/(?:options|many)$/
const ROLE_CHANGE_PATH = /^\/api\/projects\/[^/]+\/roles\/change$/

const DEFAULT_PORTS: Readonly<Record<string, string>> = { 'http:': '80', 'https:': '443' }

/**
 * The Host header values that name APP_ORIGIN, lower case: its host[:port], plus host:80 or
 * host:443 when the origin uses the scheme's default port (and so carries none).
 */
export function expectedHosts(appOrigin: string): ReadonlySet<string> {
  const url = new URL(appOrigin)
  const host = url.host.toLowerCase()
  const defaultPort = DEFAULT_PORTS[url.protocol]
  return new Set(
    url.port === '' && defaultPort !== undefined
      ? [host, `${url.hostname}:${defaultPort}`]
      : [host],
  )
}

/** nosniff and Referrer-Policy on every response; no-store where `noStore` says so. */
export const securityHeaders =
  (noStore: (path: string) => boolean): MiddlewareHandler =>
  async (c, next) => {
    await next()
    c.res.headers.set('X-Content-Type-Options', 'nosniff')
    c.res.headers.set('Referrer-Policy', 'same-origin')
    if (noStore(c.req.path)) c.res.headers.set('Cache-Control', 'no-store')
  }

/**
 * Every /api request, GET included, must carry a Host header naming APP_ORIGIN (letter case and
 * a default port aside); else 403 origin_rejected. This is the DNS-rebinding defence: a page on
 * another name that resolves to this server sends its own name as Host. A reverse proxy must pass
 * the browser's Host through (or set it to the public host).
 *
 * A state-changing request then needs:
 *   1. an `Origin` header, when present, exactly equal to APP_ORIGIN, whatever Sec-Fetch-Site says;
 *   2. without `Origin`, `Sec-Fetch-Site: same-origin`;
 * else 403 origin_rejected; and a JSON body type, else 415. Hono's own csrf() is not used: it lets
 * JSON requests through unchecked.
 */
export const originAndTypeGuard = (appOrigin: string, logger: Logger): MiddlewareHandler => {
  const hosts = expectedHosts(appOrigin)
  return async (c, next) => {
    const host = c.req.header('host')
    const stateChanging = STATE_CHANGING.has(c.req.method)
    const origin = c.req.header('origin')
    const hostOk = host !== undefined && hosts.has(host.toLowerCase())
    const originOk =
      origin !== undefined ? origin === appOrigin : c.req.header('sec-fetch-site') === 'same-origin'
    if (!hostOk || (stateChanging && !originOk)) {
      logger.info('origin rejected', { route: routeOf(c), status: 403 })
      return c.json(fail('origin_rejected'), 403)
    }
    if (!stateChanging) return next()
    const mediaType = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
    if (mediaType !== 'application/json') return c.json(fail('unsupported_media_type'), 415)
    return next()
  }
}

/**
 * The limit of a body that is large enough to wait: nobody reads it before the session and the place of
 * the person are asked for (project-route.ts). One that says it is too long is refused here. One that
 * says no length is measured by whoever reads it, piece by piece; past the limit no more of it is read
 * and the reader gets BodyTooLargeError, which app.onError answers.
 */
const limitWhenRead = (maxSize: number): MiddlewareHandler => {
  const measured = (body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> => {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    let size = 0
    return new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          reader ??= body.getReader()
          const { done, value } = await reader.read()
          if (done) {
            controller.close()
            return
          }
          size += value.length
          // the rest is left where it is: to cancel it would close the connection before the answer
          if (size > maxSize) controller.error(new BodyTooLargeError())
          else controller.enqueue(value)
        },
      },
      { highWaterMark: 0 },
    )
  }
  return (c, next) => {
    const { headers } = c.req.raw
    if (headers.has('content-length') && !headers.has('transfer-encoding')) {
      const isTooLong = Number(headers.get('content-length')) > maxSize
      return isTooLong ? Promise.resolve(c.json(fail('payload_too_large'), 413)) : next()
    }
    const { body } = c.req.raw
    if (body !== null) c.req.raw = new Request(c.req.raw, { body: measured(body), duplex: 'half' })
    return next()
  }
}

/** 413 payload_too_large above the limit, whether or not Content-Length is sent. */
export const apiBodyLimit = (): MiddlewareHandler => {
  const limitTo = (maxSize: number): MiddlewareHandler =>
    bodyLimit({ maxSize, onError: (c) => c.json(fail('payload_too_large'), 413) })
  const usual = limitTo(API_BODY_LIMIT_BYTES)
  const roleChange = limitTo(ROLE_CHANGE_BODY_LIMIT_BYTES)
  const record = limitTo(RECORD_BODY_LIMIT_BYTES)
  const arrangement = limitTo(ARRANGEMENT_BODY_LIMIT_BYTES)
  const cardLayout = limitTo(CARD_LAYOUT_BODY_LIMIT_BYTES)
  const options = limitTo(OPTIONS_BODY_LIMIT_BYTES)
  const recordBatch = limitWhenRead(RECORD_BATCH_BODY_LIMIT_BYTES)
  const importRows = limitWhenRead(IMPORT_BODY_LIMIT_BYTES)
  const mapping = limitWhenRead(MAPPING_BODY_LIMIT_BYTES)
  const recordOptions = limitWhenRead(RECORD_OPTIONS_BODY_LIMIT_BYTES)
  const recordSearch = limitWhenRead(RECORD_BODY_LIMIT_BYTES)
  const limitOf = (path: string): MiddlewareHandler => {
    if (RECORD_BATCH_PATH.test(path)) return recordBatch
    if (IMPORT_CHUNK_PATH.test(path) || IMPORT_ASK_PATH.test(path)) return importRows
    if (MAPPING_PATH.test(path)) return mapping
    if (RECORD_OPTIONS_PATH.test(path)) return recordOptions
    if (RECORD_SEARCH_PATH.test(path)) return recordSearch
    if (RECORD_PATH.test(path)) return record
    if (ARRANGEMENT_PATH.test(path)) return arrangement
    if (CARD_LAYOUT_PATH.test(path)) return cardLayout
    if (OPTIONS_PATH.test(path)) return options
    return ROLE_CHANGE_PATH.test(path) ? roleChange : usual
  }
  return (c, next) => limitOf(c.req.path)(c, next)
}
