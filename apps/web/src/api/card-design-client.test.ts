import { describe, expect, it } from 'vitest'
import { cardDesign, planArrangeCard } from '../../../../libs/engine/src/index.ts'
import {
  designOf,
  draftOf,
  WRITTEN,
} from '../../../../libs/engine/tests/cards/arrange-card-fixture.ts'
import { accessTo } from '../../../../libs/engine/tests/cards/card-fixture.ts'
import { PROJECT_1 } from '../test/fixtures.ts'
import { fakeApi, ok, type FakeApi } from '../test/harness.tsx'
import { createApiClient } from './api-client.ts'
import { createCardDesignClient, type CardDesignClient } from './card-design-client.ts'

// The three requests of "Kartı düzenle" (decision 0032, 7c), over what the engine itself says: the answer of the server is
// that with little around it.

const AT = `/api/projects/${PROJECT_1}/cards/asset`
const PERSON = '0b7c2f7e-1a7b-4d0e-9a51-6a1d1f3c2b10'
const change = { id: 'patch-1', versionId: 'version-2', at: '2026-12-29T18:00:00.000Z' }
const clientFor = (
  routes: Parameters<typeof fakeApi>[0],
): { readonly api: FakeApi; readonly client: CardDesignClient } => {
  const api = fakeApi(routes)
  return { api, client: createCardDesignClient(createApiClient({ fetchFn: api.fetchFn })) }
}
const access = accessTo(WRITTEN)

describe('the client of the arrangement of a card', () => {
  it('reads the card as the engine says it', async () => {
    const undo = { patchId: 'patch-1', at: change.at }
    const answer = { baseVersionId: 'version-1', isOutdated: false, ...designOf(WRITTEN), undo }
    const { client } = clientFor({ [`GET ${AT}/design?person=${PERSON}`]: ok(answer) })
    expect(await client.design(PROJECT_1, 'asset', PERSON)).toEqual({ ok: true, data: answer })
    expect(cardDesign(WRITTEN, access, 'asset')?.tabs.length).toBeGreaterThan(1)
  })

  it('reads all that the engine says of a change, and sends the card as it is asked for', async () => {
    const { type, tabs, hidden } = draftOf(designOf(WRITTEN))
    const [general, second, ...others] = tabs
    if (general === undefined || second === undefined) throw new Error('no tabs')
    // hidden, shown, moved, renamed, closed, added and removed: something of every kind
    const [one, two, ...boxes] = general.boxes
    if (one === undefined || two === undefined) throw new Error('no boxes')
    const [away, ...stays] = one.fields
    const [shown, ...stillHidden] = hidden
    if (away === undefined || shown === undefined) throw new Error('no fields')
    const asked = {
      tabs: [
        { ...general, boxes: [{ ...one, label: 'Other', fields: stays }, ...boxes] },
        ...others,
        { ...second, label: 'Later' },
        {
          ...{ id: null, label: 'New' },
          boxes: [{ id: null, label: 'Box', off: true as const, fields: [shown, ...two.fields] }],
        },
      ],
      hidden: [...stillHidden, away],
    }
    let n = 0
    const plan = planArrangeCard(WRITTEN, access, { type, ...asked }, () => {
      n += 1
      return `f${String(n).padStart(11, '0')}`
    })
    if (!plan.ok) throw new Error(JSON.stringify(plan))
    const { tabs: t, boxes: b, fields: f } = plan.effect
    for (const list of [t.added, t.renamed, t.moved, b.added, b.removed, b.renamed, b.closed])
      expect(list).not.toEqual([])
    for (const list of [f.moved, f.hidden, f.shown]) expect(list).not.toEqual([])
    const effect = { ...plan.effect, endsInstallUndo: true }
    // a box that is closed says so, wherever it is named
    const closed = { ...effect, boxes: { ...b, added: b.added.map((x) => ({ ...x, off: true })) } }
    const { api, client } = clientFor({
      [`POST ${AT}/layout`]: ok({ result: 'effect', effect: closed }),
    })
    const what = { id: 'patch-1', person: PERSON, baseVersionId: 'version-1', confirmed: false }
    const body = { ...what, hidden: asked.hidden, tabs: [] }
    expect(await client.arrange(PROJECT_1, 'asset', body)).toEqual({
      ...{ ok: true, data: { result: 'effect', effect: closed } },
    })
    expect(api.calls).toEqual([{ key: `POST ${AT}/layout`, body }])
  })

  it('says what was done, and what was taken back', async () => {
    const { api, client } = clientFor({
      [`POST ${AT}/layout`]: ok({ result: 'applied', change }),
      [`POST ${AT}/layout/revert`]: ok({ result: 'applied', change }),
    })
    const what = { id: 'patch-1', person: PERSON, baseVersionId: 'version-1', confirmed: true }
    const arranged = await client.arrange(PROJECT_1, 'asset', { ...what, tabs: [], hidden: [] })
    expect(arranged).toEqual({ ok: true, data: { result: 'applied', change } })
    const asked = { id: 'patch-2', person: PERSON, patchId: 'patch-1' }
    expect(await client.revert(PROJECT_1, 'asset', asked)).toEqual({ ok: true, data: change })
    expect(api.calls.at(-1)).toEqual({ key: `POST ${AT}/layout/revert`, body: asked })
  })
})
