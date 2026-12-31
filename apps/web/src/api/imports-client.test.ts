import { describe, expect, expectTypeOf, it } from 'vitest'
import type * as engine from '../../../../libs/engine/src/index.ts'
import { createApiClient } from './api-client.ts'
import { createImportsClient, type KeepMappingRequest, type RunRequest } from './imports-client.ts'

const RUN = {
  ...{ id: 'r', type: 'tree', status: 'writing', isStale: false, lastPart: 0, nextUndo: null },
  ...{ planned: 0, opened: 0, changed: 0, refused: 0, texts: 0, fileName: null, fileHash: null },
  ...{ canResume: true, canUndo: true },
}
interface Sent {
  readonly url: string
  readonly method: string | undefined
  readonly body: unknown
}

describe('the requests of an upload', () => {
  it('are sent where the server takes them; what carries rows goes as the very text it was given', async () => {
    const sent: Sent[] = []
    const fetchFn = ((url: string, init: RequestInit) => {
      sent.push({ url, method: init.method, body: init.body })
      return Promise.resolve(Response.json({ success: true, data: RUN, error: null }))
    }) as typeof fetch
    const client = createImportsClient(createApiClient({ fetchFn }))
    const asked: RunRequest = {
      ...{ person: 'me', type: 'tree', importId: 'list', mappingId: null },
      ...{ fileName: 'a.xlsx', fileHash: 'h', fileRows: 1 },
    }
    expect(await client.openRun('p', 'r', asked)).toEqual({ ok: true, data: RUN })
    await client.run('p', 'r')
    await client.writeChunk('p', 'r', 3, '{ "rows": [] }')
    await client.stopRun('p', 'r', 'me')
    await client.checkUndo('p', 'r', { person: 'me', before: null })
    await client.undoPart('p', 'r', { person: 'me', part: 2 })
    await client.compare('p', 'tree', '{"rows" : []}')
    await client.opens('p', 'tree', '{"opens" : []}')
    expect(sent.map(({ method, url }) => `${String(method)} ${url}`)).toEqual([
      ...['PUT /api/projects/p/imports/r', 'GET /api/projects/p/imports/r'],
      ...['POST /api/projects/p/imports/r/chunks/3', 'POST /api/projects/p/imports/r/stop'],
      ...['POST /api/projects/p/imports/r/undo/check', 'POST /api/projects/p/imports/r/undo'],
      'POST /api/projects/p/records/tree/import/compare',
      'POST /api/projects/p/records/tree/import/opens',
    ])
    expect([2, 6, 7].map((at) => sent[at]?.body)).toEqual([
      ...['{ "rows": [] }', '{"rows" : []}', '{"opens" : []}'],
    ])
  })

  it('read and keep the mappings of a type', async () => {
    const sent: Sent[] = []
    const { person, ...said } = {
      ...{ person: 'me', name: 'a.xlsx', sheetName: null, headerHash: 'h', version: null },
      document: {
        ...{ form: 1 as const, header_rows: 1 as const },
        ...{ columns: [], values: [], answers: [], fixes: [] },
      },
    }
    const mapping = { ...said, id: 'm', usedAt: '2026-12-31T09:00:00Z', version: 1 }
    const fetchFn = ((url: string, init: RequestInit) => {
      sent.push({ url, method: init.method, body: init.body })
      const data = init.method === 'PUT' ? mapping : { mappings: [mapping] }
      return Promise.resolve(Response.json({ success: true, data, error: null }))
    }) as typeof fetch
    const client = createImportsClient(createApiClient({ fetchFn }))
    const asked: KeepMappingRequest = { person, ...said }
    expect(await client.mappings('p', 'tree')).toEqual({ ok: true, data: { mappings: [mapping] } })
    expect(await client.keepMapping('p', 'tree', 'm', asked)).toEqual({ ok: true, data: mapping })
    expect(sent.map(({ method, url }) => `${String(method)} ${url}`)).toEqual([
      'GET /api/projects/p/records/tree/import/mappings',
      'PUT /api/projects/p/records/tree/import/mappings/m',
    ])
    expect(JSON.parse(String(sent[1]?.body))).toEqual(asked)
  })

  it('open an upload with what the engine reads', () => {
    expectTypeOf<RunRequest>().toEqualTypeOf<engine.RunRequest>()
  })
})
