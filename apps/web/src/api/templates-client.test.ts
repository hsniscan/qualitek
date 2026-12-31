import { describe, expect, it } from 'vitest'
import {
  accountTemplate,
  APPLY,
  OF_ACCOUNT,
  OF_PROJECT,
  projectTemplate,
  REMOVE,
  RENAME,
  SAVE,
  TEMPLATE_1,
} from '../templates/test-support.ts'
import { ACCOUNT_A, INSTALL_1, PROJECT_1 } from '../test/fixtures.ts'
import { fail, fakeApi, ok, type FakeApi } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import { createTemplatesClient, type TemplatesClient } from './templates-client.ts'

const clientFor = (
  routes: Parameters<typeof fakeApi>[0],
): { api: FakeApi; client: TemplatesClient } => {
  const api = fakeApi(routes)
  return { api, client: createTemplatesClient(createApiClient({ fetchFn: api.fetchFn })) }
}

describe('templates client', () => {
  it('reads both lists, also where nobody can be named', async () => {
    const own = [projectTemplate({ createdBy: null })]
    const all = [accountTemplate()]
    const { client } = clientFor({
      [OF_PROJECT]: ok({ templates: own }),
      [OF_ACCOUNT]: ok({ templates: all }),
    })
    expect(await client.projectTemplates(PROJECT_1)).toEqual({ ok: true, data: own })
    expect(await client.accountTemplates(ACCOUNT_A)).toEqual({ ok: true, data: all })
  })

  it('sends what the server reads, and nothing of the document', async () => {
    const saved = ok({ template: projectTemplate() })
    const { api, client } = clientFor({
      [SAVE]: saved,
      [RENAME]: saved,
      [REMOVE]: ok({}),
      [APPLY]: ok({ install: { id: INSTALL_1 }, project: { id: PROJECT_1 } }, 201),
    })
    const answers = [
      await client.saveTemplate(PROJECT_1, { id: TEMPLATE_1, name: 'A' }),
      await client.renameTemplate(ACCOUNT_A, TEMPLATE_1, 'B'),
      await client.removeTemplate(ACCOUNT_A, TEMPLATE_1),
      await client.applyTemplate(PROJECT_1, { id: INSTALL_1, templateId: TEMPLATE_1 }),
    ]
    expect(answers.map((answer) => answer.ok)).toEqual([true, true, true, true])
    expect(api.calls.map(({ body }) => body)).toEqual([
      { id: TEMPLATE_1, name: 'A' },
      { name: 'B' },
      {},
      { id: INSTALL_1, templateId: TEMPLATE_1 },
    ])
  })

  it('keeps the reasons of a setup that was rejected', async () => {
    const problems = [{ code: 'no_admin_role' }, { code: 'unheard_of' }]
    const { client } = clientFor({ [SAVE]: fail(422, 'template_rejected', { problems }) })
    const answer = await client.saveTemplate(PROJECT_1, { id: TEMPLATE_1, name: 'A' })
    expect(answer).toMatchObject({
      error: { code: 'template_rejected', problems: [{ code: 'no_admin_role' }] },
    })
  })
})
