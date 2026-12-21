// The HTTP server and its limits (L1): a client that sends its headers or body too slowly, or one
// connection too many, is cut off instead of holding a socket open.
import type { Server, ServerOptions } from 'node:http'
import type { AddressInfo } from 'node:net'
import { serve } from '@hono/node-server'
import type { Hono } from 'hono'

export interface ServerLimits {
  /** The whole header block must arrive within this time (else 408 and close). */
  readonly headersTimeoutMs: number
  /** The whole request, body included, must arrive within this time (else 408 and close). */
  readonly requestTimeoutMs: number
  /** An idle keep-alive connection is closed after this time. */
  readonly keepAliveTimeoutMs: number
  /** How often Node checks the two timeouts above; a cut-off can come this much later. */
  readonly connectionsCheckingIntervalMs: number
  /** Connections beyond this number are closed as soon as they open (API_MAX_CONNECTIONS). */
  readonly maxConnections: number
}

export const DEFAULT_SERVER_LIMITS: ServerLimits = {
  headersTimeoutMs: 10_000,
  requestTimeoutMs: 30_000,
  keepAliveTimeoutMs: 5_000,
  connectionsCheckingIntervalMs: 1_000,
  maxConnections: 1000,
}

/** The node:http options for the limits (maxConnections is a property of the server instead). */
export function serverOptions(limits: ServerLimits): ServerOptions {
  return {
    headersTimeout: limits.headersTimeoutMs,
    requestTimeout: limits.requestTimeoutMs,
    keepAliveTimeout: limits.keepAliveTimeoutMs,
    connectionsCheckingInterval: limits.connectionsCheckingIntervalMs,
  }
}

export interface StartedServer {
  readonly server: Server
  readonly address: AddressInfo
  readonly close: () => Promise<void>
}

export interface StartOptions {
  readonly hostname: string
  readonly port: number
  readonly limits: ServerLimits
}

/** Starts the app on node:http with the limits; resolves once it listens. */
export function startServer(app: Hono, options: StartOptions): Promise<StartedServer> {
  return new Promise((resolve, reject) => {
    const server = serve(
      {
        fetch: app.fetch,
        hostname: options.hostname,
        port: options.port,
        serverOptions: serverOptions(options.limits),
      },
      (address) => {
        server.off('error', reject)
        resolve({
          server,
          address,
          close: () =>
            new Promise((done) => {
              server.closeAllConnections()
              server.close(() => {
                done()
              })
            }),
        })
      },
    ) as Server
    server.maxConnections = options.limits.maxConnections
    server.once('error', reject)
  })
}
