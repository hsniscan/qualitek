import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { AS_DEFINED, type OwnArrangement } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { messages } from '../messages.ts'
import { at, comeBackToTheTab, openShell, withMenu } from '../shell/test-support.ts'
import '../table-design/designing.ts'
import { DESIGN } from '../table-design/test-design.ts'
import { menuModule, named, PROJECT_1 } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  flush,
  gate,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'

// Everybody has another arrangement of a table, and what a person had made of the one before is gone (decision 0031,
// 6b-6, K35): their page says so once.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const VIEW = `GET ${under}/views/lift_list`
const SAVE = `POST ${under}/views/lift_list/arrangement`
const DESIGNS = `GET ${under}/views/lift_list/design?person=${user.id}`
const REVERT = `POST ${under}/views/lift_list/columns/revert`
const ROWS = `POST ${under}/records/lift/query`
const COUNT = `POST ${under}/records/lift/count`
const [ONE, OTHER, THIRD] = ['3f9a0c71be24', '0b1c2d3e4f50', 'a1a2a3a4a5a6']

const TEXT =
  'Bu tablonun ortak düzeni değişti. Kendi yaptığınız sıra ve gizlemeler kalktı. “Sütunlar” ile yine değiştirebilirsiniz.'

/** What the server has by now; a test changes it. */
interface Now {
  layout: string | null
  /** The paths in the order of everybody, and those that start hidden for them. */
  order: readonly string[]
  hidden: readonly string[]
  /** What this person has kept. */
  own: OwnArrangement
  mayDesign: boolean
}
const NAMES: Readonly<Record<string, string>> = { lift_no: 'Asansör no', floor: 'Kat', load: 'Yük' }
const MINE: OwnArrangement = {
  ...{ ...AS_DEFINED, layout: ONE, shown: [], hidden: ['floor'], dense: true },
}

/** The arrangement for everybody is another one than theirs was made on, unless the test says otherwise. */
function server(first: Partial<Now>): { readonly now: Now; readonly routes: Handlers } {
  const now: Now = {
    ...{ layout: OTHER, order: ['load', 'floor'], hidden: [], own: MINE, mayDesign: false },
    ...first,
  }
  const stamp = (): string => `stamp-${now.layout ?? 'none'}`
  // As apps/api/src/projects/views/arrangement.ts.
  const arrangement = (): object => {
    const { layout, hidden, shown, order, open, dense } = now.own
    const holds = layout === now.layout
    const mine = holds ? { hidden, shown, order } : { hidden: [], shown: [], order: [] }
    const starting = now.hidden.filter((path) => !mine.shown.includes(path))
    const wasReset = !holds && [...hidden, ...shown, ...order].length > 0
    return {
      ...{ hidden: [...starting, ...mine.hidden], order: mine.order, open, dense },
      ...(wasReset ? { wasReset } : {}),
    }
  }
  const columns = (): readonly object[] =>
    ['lift_no', ...now.order].map((path) => ({
      ...{ path, label: named(NAMES[path] ?? path), name: named(NAMES[path] ?? path) },
      type: 'text',
      ...(path === 'lift_no' ? { frozen: true } : {}),
      ...(now.hidden.includes(path) ? { hidden: true } : {}),
    }))
  const lift = { id: 'lift-1', version: 1, key: null, closed: [], values: { lift_no: 'A1' } }
  return {
    now,
    routes: {
      [VIEW]: (body) =>
        ok({
          ...{ id: 'lift_list', stamp: stamp(), person: user.id, recordType: 'lift' },
          ...{ label: named('Asansör listesi'), edit: 'none', waits: null, form: null },
          ...{ lists: {}, filters: [], saved: [], sort: [{ path: 'lift_no' }] },
          ...{ layout: now.layout, columns: columns(), arrangement: arrangement() },
          ...(now.mayDesign ? { design: true } : {}),
        })(body),
      [SAVE]: (body) => {
        now.own = (body as { readonly arrangement: OwnArrangement }).arrangement
        return ok({})(body)
      },
      [ROWS]: (body) => ok({ rows: [lift], hasMore: false, stamp: stamp() })(body),
      [COUNT]: (body) => ok({ count: 1, stamp: stamp() })(body),
    },
  }
}
type Handlers = Record<string, Handler>

interface Site {
  readonly api: FakeApi
  readonly now: Now
}
async function open(first: Partial<Now> = {}, more: Handlers = {}): Promise<Site> {
  const { now, routes } = server(first)
  const menu = {
    disciplines: [],
    modules: [
      menuModule('lifts', 'Asansörler', null, [
        { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
      ]),
    ],
  }
  const path = at('m/lifts')
  const api = await openShell(withMenu(menu), { path, routes: { ...routes, ...more } })
  return { api, now }
}
/** The table hears of it with the next answer, and is read anew. */
async function changed({ now }: Site, next: Partial<Now>): Promise<void> {
  Object.assign(now, next)
  await comeBackToTheTab()
  await flush()
}

const note = (): HTMLElement | null => getContainer().querySelector('.columns-reset')
const said = (): string | undefined => note()?.querySelector('[role="status"]')?.textContent
const unsaved = (): string | undefined =>
  getContainer().querySelector('.columns-unsaved p')?.textContent
const headings = (): readonly (string | null)[] =>
  [...getContainer().querySelectorAll('[role="columnheader"]')].map((one) =>
    one.getAttribute('aria-label'),
  )
const turnBox = async (name: string): Promise<void> => {
  await click(button(tr.columns))
  await turnBoxIn(name)
}
/** With "Sütunlar" open. */
const turnBoxIn = async (name: string): Promise<void> => {
  const box = getContainer().querySelector<HTMLElement>(`input[aria-label="${name}"]`)
  if (box === null) throw new Error(`no box ${name}`)
  await click(box)
  await flush()
}
/** Longer than a press is not taken for once another page has come. */
const longEnough = (): Promise<void> =>
  act(() => new Promise<undefined>((resolve) => setTimeout(resolve, 800)))
const seen = async (): Promise<void> => {
  await click(button(tr.columns_changed_seen))
  await flush()
}
const kept = ({ api }: Site): readonly OwnArrangement[] =>
  api
    .calledWith(SAVE)
    .map(({ body }) => (body as { readonly arrangement: OwnArrangement }).arrangement)

describe('the note that everybody has another arrangement now', () => {
  it('stands over the table, which is as everybody has it; nothing is kept by itself', async () => {
    const site = await open()
    expect(said()).toBe(TEXT)
    expect(note()?.querySelector('b')?.textContent).toBe('Bu tablonun ortak düzeni değişti.')
    expect(headings()).toEqual(['Asansör no', 'Yük', 'Kat'])
    expect(kept(site)).toEqual([])
  })

  it('goes with "Tamam", which keeps that they are on the new one; the focus is on "Sütunlar"', async () => {
    const site = await open({ hidden: ['load'] })
    await seen()
    expect(note()).toBeNull()
    expect(document.activeElement).toBe(button(tr.columns))
    // Low rows are theirs still; of what starts hidden nothing is kept as if they had asked for it.
    expect(kept(site)).toEqual([{ ...AS_DEFINED, dense: true, layout: OTHER, shown: [] }])
    expect(unsaved()).toBeUndefined()
  })

  it('goes with the first change of their own, which is kept with the new one', async () => {
    const site = await open()
    await turnBox('Yük')
    expect(note()).toBeNull()
    expect(headings()).toEqual(['Asansör no', 'Kat'])
    expect(kept(site)).toEqual([
      { ...AS_DEFINED, dense: true, layout: OTHER, shown: [], hidden: ['load'] },
    ])
  })

  it('does not come again when the table is read anew, though the server does not know yet', async () => {
    const held = gate()
    const site = await open({}, { [SAVE]: held.handler })
    await seen()
    // Something else has changed in the table: another stamp, the same arrangement.
    const row = { id: 'lift-1', version: 1, key: null, closed: [], values: { lift_no: 'A2' } }
    const rows = site.api.routes.get(ROWS)
    site.api.routes.set(ROWS, ok({ rows: [row], hasMore: false, stamp: 'another' }))
    const reads = site.api.calledWith(VIEW).length
    const answer = site.api.routes.get(VIEW)
    if (answer === undefined || rows === undefined) throw new Error('no table')
    site.api.routes.set(VIEW, (body) => {
      site.api.routes.set(ROWS, rows)
      return answer(body)
    })
    await comeBackToTheTab()
    await flush()
    expect(site.api.calledWith(VIEW)).toHaveLength(reads + 1)
    expect(headings()).toEqual(['Asansör no', 'Yük', 'Kat'])
    expect(note()).toBeNull()
  })

  it('that it could not be kept is said as ever, and tried again', async () => {
    const site = await open({}, { [SAVE]: fail(500, 'internal_error') })
    await seen()
    expect(note()).toBeNull()
    expect(unsaved()).toBe(tr.columns_not_saved)
    site.api.routes.set(SAVE, ok({}))
    await click(button(tr.retry))
    await flush()
    expect(unsaved()).toBeUndefined()
    expect(note()).toBeNull()
    expect(kept(site)).toHaveLength(2)
    expect(kept(site)[1]).toEqual(kept(site)[0])
  })

  it('is not there where nothing of theirs is gone', async () => {
    await open({ own: { ...MINE, hidden: [] } })
    expect(headings()).toEqual(['Asansör no', 'Yük', 'Kat'])
    expect(note()).toBeNull()
  })
})

it('the panel of the table takes what the person has on the screen now, not what was read', async () => {
  const layout = {
    columns: ['lift_no', 'floor', 'load'].map((path) => ({
      ...{ path, label: named(NAMES[path] ?? path) },
      ...(path === 'lift_no' ? { frozen: true } : {}),
    })),
    ...{ hidden: [], ready: ['lift_no', 'floor', 'load'] },
  }
  const shown = ok({ ...DESIGN, layout })
  await open({ layout: ONE, order: ['floor', 'load'], mayDesign: true }, { [DESIGNS]: shown })
  // They had hidden one, and now another one too.
  await turnBox('Kat')
  await turnBoxIn('Yük')
  await click(button(tr.columns_design))
  await flush()
  await longEnough()
  await click(button('Sıra ve görünüm'))
  await longEnough()
  await click(button('Kendi ekranımdaki düzeni al'))
  const boxes = [...getContainer().querySelectorAll<HTMLInputElement>('.layout-row input')]
  expect(boxes.map(({ ariaLabel, checked }) => [ariaLabel, checked])).toEqual([
    ...[
      ['Kat', true],
      ['Yük', false],
    ],
  ])
})

describe('an arrangement for everybody that changes while the table is open', () => {
  it('is on the screen, nothing of the one before with it, and is told; each once', async () => {
    const site = await open({ layout: ONE })
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    expect(note()).toBeNull()

    await changed(site, { layout: OTHER, order: ['floor', 'load'], hidden: ['load'] })
    expect(headings()).toEqual(['Asansör no', 'Kat'])
    expect(said()).toBe(TEXT)
    await turnBox('Yük')
    expect(headings()).toEqual(['Asansör no', 'Kat', 'Yük'])
    expect(note()).toBeNull()
    expect(site.now.own).toMatchObject({ layout: OTHER, shown: ['load'], hidden: [] })

    // Another one after that is news again.
    await changed(site, { layout: THIRD, order: ['load', 'floor'], hidden: ['floor'] })
    expect(headings()).toEqual(['Asansör no', 'Yük'])
    expect(said()).toBe(TEXT)
  })

  it('is not told to the person who has changed it on this page', async () => {
    const [when, first] = ['2026-12-27T10:00:00.000Z', DESIGN]
    const undo = {
      ...{ patchId: 'patch-1', is: 'arrange', at: when, isUsed: false },
      counts: { moved: 1, hidden: 0, shown: 0 },
    }
    const layout = { columns: [], hidden: [], ready: [] }
    // They take back what somebody else had done: that too is a change for everybody.
    const site: Site = await open(
      { layout: ONE, mayDesign: true },
      { [DESIGNS]: ok({ ...first, layout, undo }) },
    )
    site.api.routes.set(REVERT, (body) => {
      site.now.layout = OTHER
      site.api.routes.set(DESIGNS, ok({ ...first, layout, baseVersionId: 'version-2' }))
      const change = { id: 'patch-2', versionId: 'version-2', at: when }
      return ok({ result: 'applied', change }, 201)(body)
    })
    await click(button(tr.columns))
    await click(button(tr.columns_design))
    await act(() => vi.dynamicImportSettled())
    await flush()
    await longEnough()
    await click(button('Geri al'))
    await flush()
    await flush()
    expect(site.api.calledWith(REVERT)).toHaveLength(1)
    expect(site.api.calledWith(VIEW)).toHaveLength(2)
    expect(headings()).toEqual(['Asansör no', 'Yük', 'Kat'])
    expect(note()).toBeNull()
  })
})
