import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import '../grid/row-menu/RowMenu.tsx'
import { layOutGrids } from '../grid/test-support.tsx'
import '../record-acts/acts.ts'
import { at, openShell, withMenu } from '../shell/test-support.ts'
import { OPEN_MS } from '../standing/standing-run.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  gate,
  ok,
  setupDom,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'

// Deleting a row of a table (decision 0023, NK-3 §1, §2 and §5), in the page and from made-up answers: who may, what is
// asked, and what is said when it was not done. When what is sent is in record-acts/deletion-run.test.ts.

const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const [VIEW, ROWS] = [`GET ${under}/views/rule_list`, `POST ${under}/records/lift_rule/query`]
const COUNT = `POST ${under}/records/lift_rule/count`
const DELETE = `POST ${under}/records/lift_rule/rule-3/delete`
const UPDATE = `POST ${under}/records/lift_rule/rule-3/update`
const [FILLS, APPLY] = [`GET ${under}/fills/lift_rule`, `POST ${under}/fills/lift_rule/apply`]
const REVERT = `POST ${under}/operations/op-del/revert`
const ME = 'GET /api/auth/me'

const MENU: MenuFixture = {
  disciplines: [],
  modules: [
    menuModule('rules', 'Kurallar', null, [
      { id: 'rule_list', type: 'grid', label: named('Kural listesi') },
    ]),
  ],
}
const column = (path: string, name: string, more: object = {}): object => ({
  ...{ path, label: named(name), name: named(name), type: 'text' },
  ...more,
})
const FORM = {
  ...{ recordType: 'lift_rule', recordLabel: named('Kural'), label: named('Kural ekle') },
  ...{ sections: [], ranges: [], oneOf: [], lookups: [] },
  sentence: {
    parts: [],
    values: [
      {
        texts: [{ names: ['rate'], text: named('Oranı {rate}') }],
        fields: [{ name: 'rate', field: { type: 'text' } }],
        ...{ empty: null, group: null },
      },
    ],
    ...{ paths: ['rate'], languages: ['tr'] },
  },
}
/** A table of rules, of somebody who puts them to the lifts and may delete them. */
const view = (more: object = {}): object => ({
  ...{ id: 'rule_list', stamp: 'first', person: user.id, recordType: 'lift_rule' },
  ...{ label: named('Kural listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: 'standing', arrangement: AS_DEFINED, sort: [], form: FORM, bin: true },
  ...{ fills: true, appliesTo: [named('Asansör')] },
  columns: [
    column('rule_no', 'Kural no'),
    column('rate', 'Oran', { write: { field: 'rate', required: false } }),
  ],
  ...more,
})
const PLAIN = { form: null, fills: undefined, appliesTo: undefined, waits: null }
const record = (n: number, more: object = {}): object => ({
  ...{ id: `rule-${String(n)}`, version: 1, key: `K-${String(n)}`, closed: [] },
  values: { rule_no: `K-${String(n)}`, rate: String(n * 10) },
  ...more,
})
const rows = (canDelete = true): Handler =>
  ok({
    rows: [1, 2, 3].map((n) =>
      record(n, { can: { delete: canDelete, assign: false, writable: 0 } }),
    ),
    ...{ hasMore: false, stamp: 'first', writableSets: [['rate']] },
  })
const counts = (used: readonly object[]): Handler =>
  ok({ types: [{ type: 'lift', changes: 4, kept: 0, used }], seen: 'rules' })
const DELETED = ok({ operationId: 'op-del', record: null, warnings: [] })
const CHANGED = {
  record: record(3, {
    version: 2,
    values: { rule_no: 'K-3', rate: '55' },
    can: { delete: true, assign: false, writable: ['rate'] },
  }),
}

const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const open = async (
  routes: Readonly<Record<string, Handler>> = {},
  more: object = {},
): Promise<FakeApi> => {
  const api = await openShell(withMenu(MENU), {
    path: at('m/rules/rule_list'),
    routes: {
      ...{ [VIEW]: ok(view(more)), [ROWS]: rows(), [COUNT]: ok({ count: 3, stamp: 'first' }) },
      ...{ [FILLS]: counts([{ id: 'rule-3', records: 120 }]), [DELETE]: DELETED },
      ...routes,
    },
  })
  await act(() => vi.dynamicImportSettled())
  await pass(OPEN_MS)
  await pass(HOLD_MS)
  return api
}
const cell = (row: number, at_ = 1): HTMLElement => {
  const found = getContainer().querySelector<HTMLElement>(
    `.grid-body [data-row="${String(row)}"] [data-column="${String(at_)}"]`,
  )
  if (found === null) throw new Error('no cell')
  return found
}
const acts = (): readonly string[] =>
  [...getContainer().querySelectorAll('[role="menuitem"]')].map((one) => one.textContent)
const dialog = (): HTMLElement | null => document.querySelector('dialog[open]')
const said = (): string => dialog()?.textContent ?? ''
const status = (): string => getContainer().querySelector('.grid-status')?.textContent ?? ''
const press = async (key: string, more: KeyboardEventInit = {}): Promise<void> => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }),
    )
  })
  await pass(1)
}
/** The question of the third rule. */
const ask = async (): Promise<void> => {
  await click(cell(2))
  await click(button('Satır işlemleri'))
  await click(button('Sil'))
}
const yes = async (): Promise<void> => {
  await pass(HOLD_MS)
  await click(button('Kaydı sil'))
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('whom it is offered', () => {
  it.each([
    ['whoever may delete the row', {}, true, ['Geçmiş', 'Sil']],
    ['nobody where the row says no', {}, false, ['Geçmiş']],
    // the rights over the type, and a project that is no archive (`bin`)
    ['nobody without the bin', { bin: undefined }, true, ['Geçmiş']],
    ['nobody in a table that is only read', { edit: 'none' }, true, ['Geçmiş']],
  ])('%s', async (_name, more, canDelete, expected) => {
    await open({ [ROWS]: rows(canDelete) }, more)
    await click(cell(2))
    await click(button('Satır işlemleri'))
    expect(acts()).toEqual(expected)
  })

  it('also whoever writes into no cell of it, and they can undo it', async () => {
    const columns = [column('rule_no', 'Kural no'), column('rate', 'Oran')]
    await open({}, { columns })
    await ask()
    await yes()
    expect(status()).toContain('K-3 silindi.')
    button('Geri al, Ctrl+Z')
  })
})

describe('the question', () => {
  it('says which, what it says, and how many have a value of it; the focus is on what changes nothing', async () => {
    const api = await open()
    await ask()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('K-3 silinsin mi?')
    expect(said()).toContain('Oranı 30')
    expect(said()).toContain('120 kaydın değeri bu satırdan geliyor (Asansör).')
    expect(said()).toContain('Yanlışlıkla silerseniz “Geri al” ile geri gelir.')
    expect(document.activeElement?.textContent).toBe('Vazgeç')
    await pass(60_000)
    expect(api.calledWith(DELETE)).toEqual([])
  })

  it('left with "Vazgeç" or Escape nothing has changed, and they are in their cell', async () => {
    const api = await open()
    await ask()
    await pass(HOLD_MS)
    await click(button('Vazgeç'))
    expect([dialog(), document.activeElement]).toEqual([null, cell(2)])
    await ask()
    act(() => {
      dialog()?.dispatchEvent(new Event('cancel', { cancelable: true }))
    })
    expect([dialog(), document.activeElement]).toEqual([null, cell(2)])
    expect(api.calledWith(DELETE)).toEqual([])
    expect(status()).not.toContain('silindi')
  })

  it.each([
    ['nobody knows how many yet', { [FILLS]: gate().handler }, {}],
    ['this person puts no rules to them', {}, { fills: undefined }],
    ['there are too many', { [FILLS]: ok({ tooMany: true, seen: 'rules' }) }, {}],
  ])('where %s it says that there may be some', async (_name, routes, more) => {
    await open(routes, more)
    await ask()
    expect(said()).toContain('Bu satırdan değer almış kayıtlar olabilir.')
    expect(said()).not.toContain('kaydın')
  })

  it('a rule that has given none has no word of it; one that has just been put to them is not said to', async () => {
    const api = await open({
      [FILLS]: counts([]),
      [APPLY]: ok({ operationId: 'op-1', types: [{ type: 'lift', changed: 4 }] }),
    })
    await ask()
    expect(said()).not.toMatch(/kaydın|olabilir/)
    await pass(HOLD_MS)
    await click(button('Vazgeç'))
    await click(button('Uygula'))
    await pass(HOLD_MS)
    expect(api.calledWith(APPLY)).toHaveLength(1)
    await ask()
    expect(said()).toContain('kayıtlar olabilir')
  })

  it('stays as it came up, whatever is counted meanwhile', async () => {
    const count = gate()
    await open({ [FILLS]: count.handler })
    await ask()
    const before = said()
    await count.release(counts([{ id: 'rule-3', records: 7 }]))
    await pass(HOLD_MS)
    expect(said()).toBe(before)
  })

  it('in a table of no rules it says that all of the record goes', async () => {
    await open({}, PLAIN)
    await ask()
    expect(said()).toContain('Yalnız bir hücresi yanlışsa silmeyin')
    expect(said()).not.toContain('Oranı')
  })
})

describe('deleted', () => {
  it('once, however fast they press; the row is pale, the line says so, and they are in its cell', async () => {
    const answer = gate()
    const api = await open({ [DELETE]: answer.handler })
    await ask()
    // the second press of a double click on "Sil"
    await click(button('Kaydı sil'))
    expect(api.calledWith(DELETE)).toEqual([])
    await yes()
    expect(button('Siliniyor').getAttribute('aria-disabled')).toBe('true')
    await click(button('Siliniyor'))
    await click(button('Vazgeç'))
    expect(dialog()).not.toBeNull()
    await answer.release(DELETED)
    expect(api.calledWith(DELETE).map(({ body }) => body)).toEqual([
      {
        ...{ requestId: expect.any(String) as string, version: 1, person: user.id },
        columns: ['rule_no', 'rate'],
      },
    ])
    expect(dialog()).toBeNull()
    expect(cell(2).closest('.grid-row')?.classList).toContain('is-deleted')
    expect(status()).toContain('K-3 silindi.')
    expect(status()).not.toContain('Bu kayıt silindi.')
    expect(document.activeElement).toBe(cell(2))
    // nothing more can be done with it, and a letter goes nowhere
    expect(status()).not.toContain('Satır işlemleri')
    await press('7')
    expect(document.querySelector('.cell-box')).toBeNull()
    expect(status()).toContain('Bu kayıt silindi.')
  })

  it('"Geri al" brings it back unasked, and "Yinele" asks before it deletes it again', async () => {
    const back = {
      operationId: 'op-back',
      ...{ reverted: 1, skipped: [], record: { ...CHANGED.record, version: 3 } },
    }
    const api = await open({ [REVERT]: ok(back) })
    await ask()
    await yes()
    await click(button('Geri al, Ctrl+Z'))
    expect(dialog()).toBeNull()
    expect(api.calledWith(REVERT)).toHaveLength(1)
    expect(cell(2).closest('.grid-row')?.classList).not.toContain('is-deleted')
    await click(button('Yinele, Ctrl+Y'))
    expect(said()).toContain('K-3 silinsin mi?')
    expect(said()).toContain('Geri aldığınız silmeyi yineliyorsunuz.')
    await click(button('Kaydı sil'))
    await pass(HOLD_MS)
    const AGAIN = `POST ${under}/operations/op-back/revert`
    expect(api.calledWith(AGAIN)).toEqual([])
    await click(button('Kaydı sil'))
    expect(api.calledWith(AGAIN)).toHaveLength(1)
  })
})

describe('what they typed into the row', () => {
  it('is saved before, and a press until then is not remembered', async () => {
    const write = gate()
    const api = await open({ [UPDATE]: write.handler })
    await click(cell(2))
    await press('9')
    await click(button('Satır işlemleri'))
    await click(button('Sil'))
    expect(api.calledWith(UPDATE)).toHaveLength(1)
    expect(said()).toContain('Son yazdığınız kaydediliyor.')
    expect(button('Kaydı sil').getAttribute('aria-disabled')).toBe('true')
    await yes()
    await write.release(ok({ operationId: 'op-w', warnings: [], record: CHANGED.record }))
    await pass(HOLD_MS)
    expect(api.calledWith(DELETE)).toEqual([])
    expect(said()).toContain('Oranı 55')
    expect(said()).not.toContain('kaydediliyor')
    await yes()
    expect(api.calledWith(DELETE).map(({ body }) => body)).toMatchObject([{ version: 2 }])
  })

  it('that was refused is to be settled first', async () => {
    const api = await open({ [UPDATE]: fail(400, 'validation_failed') })
    await click(cell(2))
    await press('9')
    await press('Enter')
    await pass(1)
    await ask()
    expect(said()).toContain('Bu satırda kaydedilmemiş değer var. Önce onu listeden sonuçlandırın.')
    await yes()
    expect(api.calledWith(DELETE)).toEqual([])
  })
})

describe('not deleted', () => {
  it('somebody else has changed it: what it says now is read first, and the press after that is taken', async () => {
    const api = await open({ [DELETE]: fail(409, 'version_conflict', CHANGED) })
    await ask()
    await yes()
    expect(said()).toContain('K-3 siz bakarken değişti.')
    expect(said()).toContain('Oranı 55')
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
    await click(button('Kaydı sil'))
    expect(api.calledWith(DELETE)).toHaveLength(1)
    api.routes.set(DELETE, DELETED)
    await yes()
    expect(api.calledWith(DELETE).at(-1)?.body).toMatchObject({ version: 2 })
    expect(dialog()).toBeNull()
  })

  it('in a table without sentences the columns that changed are named', async () => {
    const api = await open({ [DELETE]: fail(409, 'version_conflict', CHANGED) }, PLAIN)
    await ask()
    await yes()
    expect(said()).toContain('Oran: 30 → 55')
    // left at that, the rows are read again: what is on screen is older
    const before = api.calledWith(ROWS).length
    await pass(HOLD_MS)
    await click(button('Vazgeç'))
    await pass(1)
    expect(api.calledWith(ROWS).length).toBeGreaterThan(before)
  })

  it('others are linked to it: which, and nothing is left to press but "Kapat"', async () => {
    const linker = (key: string): object => ({
      ...{ type: 'lift', label: named('Asansör'), id: key, key },
    })
    const details = { records: [linker('K-3 / A1'), linker('K-3 / A2')], hasHidden: true }
    const api = await open({ [DELETE]: fail(409, 'record_linked', details) })
    await ask()
    await yes()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('K-3 silinmedi')
    expect(said()).toContain('Ona bağlı kayıtlar var. Asansör: A1, A2.')
    expect(said()).toContain('Görmediğiniz bir kayıt da ona bağlı.')
    expect([...(dialog()?.querySelectorAll('button') ?? [])].map((one) => one.textContent)).toEqual(
      ['Kapat'],
    )
    await pass(HOLD_MS)
    await click(button('Kapat'))
    expect(document.activeElement).toBe(cell(2))
    expect(api.calledWith(DELETE)).toHaveLength(1)
  })

  it.each(['record_deleted', 'not_found'])(
    '%s: the window goes, and the line says so',
    async (code) => {
      await open({ [DELETE]: fail(code === 'not_found' ? 404 : 409, code) })
      await ask()
      await yes()
      expect(dialog()).toBeNull()
      expect(status()).toContain('K-3 zaten silinmiş ya da size artık açık değil.')
    },
  )

  it.each([
    ['forbidden', 403, 'Bu kaydı silme yetkiniz yok.'],
    ['project_archived', 409, 'Proje arşivlenmiş; artık bir şey silinemez.'],
  ])('%s: why', async (code, status_, reason) => {
    await open({ [DELETE]: fail(status_, code) })
    await ask()
    await yes()
    expect(said()).toContain('K-3 silinmedi')
    expect(said()).toContain(reason)
    expect(status()).not.toContain('silindi')
  })

  it('the server is busy: the same request goes again by itself', async () => {
    const api = await open({ [DELETE]: fail(503, 'service_busy') })
    await ask()
    await yes()
    api.routes.set(DELETE, DELETED)
    await pass(2_000)
    const ids = api.calledWith(DELETE).map(({ body }) => (body as { requestId: string }).requestId)
    expect([ids.length, new Set(ids).size]).toEqual([2, 1])
    expect(status()).toContain('K-3 silindi.')
  })

  it('somebody else is signed in by now: it is asked who, and nothing is said to be deleted', async () => {
    const api = await open({ [DELETE]: fail(409, 'person_changed') })
    const before = api.calledWith(ME).length
    await ask()
    await yes()
    await pass(1)
    expect(dialog()).toBeNull()
    expect(api.calledWith(ME).length).toBeGreaterThan(before)
    expect(status()).not.toContain('silindi')
  })

  it('the session is over: the page to sign in', async () => {
    await open({ [DELETE]: fail(401, 'not_authenticated') })
    await ask()
    await yes()
    await pass(1)
    expect(getContainer().querySelector('.grid-status')).toBeNull()
    expect(getContainer().textContent).not.toContain('silindi')
    button('Giriş yap')
  })

  it('no answer: that is said; closed, the rows are read again and "Geri al" goes past nothing', async () => {
    const api = await open({ [DELETE]: fail(500, 'internal_error') })
    await ask()
    await yes()
    await pass(1_500)
    expect(said()).toContain('Silinip silinmediği bilinmiyor')
    const before = api.calledWith(ROWS).length
    await pass(HOLD_MS)
    await click(button('Kapat'))
    await pass(1)
    expect(status()).toContain('K-3 kaydının silinip silinmediği bilinmiyor, tabloya bakın.')
    expect(api.calledWith(ROWS).length).toBeGreaterThan(before)
    expect(cell(2).closest('.grid-row')?.classList).not.toContain('is-deleted')
  })
})
