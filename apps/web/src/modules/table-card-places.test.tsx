import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import type { Label } from '../grid/types.ts'
import { typeInto } from '../grid/write/test-table.tsx'
import { installDialogDouble } from '../test/dialog-double.ts'
import { click, fail, ok, setupDom, type FakeApi, type Handler } from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  card,
  dataOf,
  later,
  opened,
  openCard,
  other,
  press,
  updateOf,
  value,
  type Json,
} from './test-card-writes.ts'
import { cardOf, liftId, liftServer, recordOf, under, type LiftServer } from './test-lifts.ts'

// A place of a link on the card of a record is given another name while somebody types into it (decision 0031, K87): what
// the card says under the value, and what its two buttons do.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
installDialogDouble()
layOutGrids()

const [READ, UPDATE] = [recordOf('lift', liftId(0)), updateOf('lift', liftId(0))]
const PATH = 'crew[0]'
const OLD: Label = { tr: 'Gündüz', en: 'Day' }
const NEW: Label = { tr: 'Gece', en: 'Night' }
const PERSON: Label = { tr: 'Usta 1', en: 'Worker 1' }

let server: LiftServer
/** What is written over the place at the server, and who stands in it. */
let top: Label
let crew: string | null
let version: number
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
  ;[top, crew, version] = [OLD, null, 1]
})
/** Everything that is asked from now on is answered by the new definition. */
const rename = (): void => {
  top = NEW
  server.stamp = 'second'
}

const record = async (): Promise<Json> => {
  const data = await dataOf(server.routes[READ])
  const items =
    crew === null ? [] : [{ link: `l-${crew}`, id: crew, key: crew, label: crew, slot: 0 }]
  return {
    ...{ ...data, version },
    values: { ...(data['values'] as object), crew: { items, hiddenSlots: [] } },
    can: { delete: true, assign: true, writable: ['crew'] },
  }
}
interface Set {
  readonly slot: number
  readonly id: string | null
  readonly name: Label
}
const setIn = (body: unknown): readonly Set[] =>
  (body as { readonly changes: { readonly crew: { readonly set: readonly Set[] } } }).changes.crew
    .set
const routes: Record<string, Handler> = {
  [cardOf('lift')]: (body) =>
    other(server, cardOf('lift'), (data) => {
      const field = {
        ...{ path: PATH, label: PERSON, type: 'link', opens: 'worker' },
        write: { field: 'crew', required: false, link: true, slot: 0 },
        top: { id: 'crew:top', label: top },
      }
      const box = { kind: 'places', id: 'crew', label: { tr: 'Ekip', en: 'Crew' }, field: 'crew' }
      const [general, ...others] = data['tabs'] as { readonly boxes: readonly object[] }[]
      const boxes = [...(general?.boxes ?? []), { ...box, fields: [field] }]
      return { ...data, tabs: [{ ...general, boxes }, ...others] }
    })(body),
  [READ]: async () => ok(await record())(undefined),
  [`POST ${under}/records/lift/options`]: (body) => {
    const { resolve } = body as { readonly resolve?: readonly { readonly text: string }[] }
    const said = { stamp: server.stamp }
    return resolve === undefined
      ? ok({ ...said, options: [], hasMore: false })(undefined)
      : ok({ ...said, resolved: resolve.map(({ text }) => ({ id: text })) })(undefined)
  },
  // As the server does it: refused where the place is called something else than when the value was typed.
  [UPDATE]: async (body) => {
    const set = setIn(body)
    const fields = set.flatMap(({ name }, index) =>
      name['en'] === `${top['en'] ?? ''}, ${PERSON['en'] ?? ''}`
        ? []
        : [{ path: 'crew', index, code: 'place_renamed' }],
    )
    if (fields.length > 0) return fail(400, 'validation_failed', { fields })(body)
    crew = set[0]?.id ?? null
    version += 1
    return ok({
      ...{ operationId: 'op-crew', warnings: [], stamp: server.stamp },
      record: await record(),
    })(undefined)
  },
}
const names = (api: FakeApi): readonly (string | undefined)[] =>
  api.calledWith(UPDATE).flatMap(({ body }) => setIn(body).map(({ name }) => name['en']))
const why = (): HTMLElement | null => card().querySelector(`[data-why="${PATH}"]`)
const pressed = async (name: string): Promise<void> => {
  const all = [...(why()?.querySelectorAll('button') ?? [])]
  const found = all.find((one) => one.textContent === name)
  if (found === undefined) throw new Error(`no ${name} among ${String(why()?.textContent)}`)
  await click(found)
  await later()
}

/** Typed on the card under the old name; only the server knows the new one. */
async function asked(): Promise<FakeApi> {
  const api = await openCard(server, routes)
  await opened(PATH)
  typeInto('K-1')
  rename()
  await press('Enter')
  for (let i = 0; i < 4; i += 1) await later()
  return api
}

describe('a place of the card that has another name by the time its value is saved', () => {
  it('is told with both names under the value, and nothing is saved', async () => {
    const api = await asked()
    expect(names(api)).toEqual(['Day, Worker 1'])
    expect(crew).toBeNull()
    expect(why()?.textContent).toContain('Bu yerin adı değişti: Gündüz, Usta 1 → Gece, Usta 1.')
    expect(value(PATH)?.getAttribute('aria-label')).toBe('Gece, Usta 1: K-1, değiştir')
  })

  it('"Yine de kaydet" saves it once, under the new name', async () => {
    const api = await asked()
    await pressed('Yine de kaydet')
    expect(names(api)).toEqual(['Day, Worker 1', 'Night, Worker 1'])
    expect(crew).toBe('K-1')
    expect(why()).toBeNull()
    expect(value(PATH)?.getAttribute('aria-label')).toBe('Gece, Usta 1: K-1, değiştir')
  })

  it('"Sil" leaves the place as it is', async () => {
    const api = await asked()
    await pressed('Sil')
    expect(names(api)).toEqual(['Day, Worker 1'])
    expect(crew).toBeNull()
    expect(why()).toBeNull()
    expect(value(PATH)?.getAttribute('aria-label')).not.toContain('K-1')
  })
})
