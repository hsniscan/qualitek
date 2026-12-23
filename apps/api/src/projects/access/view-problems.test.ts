// A table that lost a part since it was installed (decision 0021 §4): the person is told nothing, the log says which
// view and which part, by ids only.
import { describe, expect, it } from 'vitest'
import type { ProjectScope } from '@qualitek/db/query'
import { captureLogger } from '../../test-support/fakes.ts'
import { SAMPLE_AREA, SAMPLE_TYPE, sampleDefinition } from '../../test-support/sample-definition.ts'
import { scriptedDb } from '../../test-support/scripted-db.ts'
import { createAccessReader } from './access-reader.ts'

const ID = '0190a000-0000-7000-8000-000000000001'
const SCOPE: ProjectScope = {
  ...{ userId: ID, accountId: ID, projectId: ID, definitionVersionId: ID },
  ...{ accountRole: null, isMember: true, roleKeys: [], partyId: null },
  ...{ projectStatus: 'active', hasDefinition: true },
}
const label = { tr: 'Gizli Ad', en: 'Secret name' }

async function logged(view: object): Promise<readonly unknown[]> {
  const modules = { [SAMPLE_AREA]: { menu: ['odd_table'], label, order: 1 } }
  const odd_table = { type: 'grid', module: SAMPLE_AREA, label, record_type: SAMPLE_TYPE, ...view }
  const document = { ...sampleDefinition(), modules, views: { odd_table } }
  const { tx } = scriptedDb([
    { when: /^select document from definition_version/, rows: [{ document }] },
  ])
  const log = captureLogger()
  const { read } = createAccessReader({ logger: log.logger })
  await read(tx, SCOPE)
  await read(tx, SCOPE)
  return log.lines.map((line): unknown => JSON.parse(line))
}

describe('a table with parts that lead nowhere', () => {
  it('is written once, with the part and the reason', async () => {
    const lines = await logged({
      columns: ['gone', 'gone_link[1].title', 'group:gone_group', 'Serbest Yazı'],
      filters: ['lost_filter'],
      sort: ['-lost_order'],
      saved_filters: [{ id: 'ready', label, where: { field: 'gone', is: 1 } }],
    })
    const about = { kind: 'view_part_unresolved', module: SAMPLE_AREA, view: 'odd_table' }
    const unknown = (part: string): object => ({ ...about, part, reason: 'unknown_field' })
    expect(lines).toMatchObject([
      {
        ...{ level: 'error', message: 'definition gives less than it says', count: 7 },
        problems: [
          ...['columns: gone', 'columns: gone_link.title', 'columns: gone_group'].map(unknown),
          // text where an id belongs is not repeated
          unknown('(not an id)'),
          ...['filters: lost_filter', 'sort: lost_order'].map(unknown),
          { ...about, part: 'saved_filters: ready', reason: 'unreadable_filter' },
        ],
      },
    ])
    expect(JSON.stringify(lines)).not.toMatch(/Gizli|Secret|Serbest/)
  })
})
