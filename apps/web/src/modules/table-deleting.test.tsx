import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import '../grid/row-menu/RowMenu.tsx'
import { layOutGrids } from '../grid/test-support.tsx'
import '../record-acts/acts.ts'
import { at, go, openShell, withMenu } from '../shell/test-support.ts'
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
const READ = `GET ${under}/records/lift_rule/rule-3`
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
const rows = (canDelete = true, which = [1, 2, 3]): Handler =>
  ok({
    rows: which.map((n) => record(n, { can: { delete: canDelete, assign: false, writable: 0 } })),
    ...{ hasMore: false, stamp: 'first', writableSets: [['rate']] },
  })
const counts = (used: readonly object[]): Handler =>
  ok({ types: [{ type: 'lift', changes: 4, kept: 0, used }], seen: 'rules' })
const LOST = fail(500, 'internal_error')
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
    ['whoever may delete the row', {}, true, ['Kartı aç', 'Geçmiş', 'Sil']],
    ['nobody where the row says no', {}, false, ['Kartı aç', 'Geçmiş']],
    // the rights over the type, and a project that is no archive (`bin`)
    ['nobody without the bin', { bin: undefined }, true, ['Kartı aç', 'Geçmiş']],
    ['nobody in a table that is only read', { edit: 'none' }, true, ['Kartı aç', 'Geçmiş']],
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
    expect(button('Kaydı sil').classList).toContain('button-danger')
    expect(document.activeElement?.textContent).toBe('Vazgeç')
    await pass(60_000)
    expect(api.calledWith(DELETE)).toEqual([])
  })

  it('left with "Vazgeç" or Escape, at once, nothing has changed, and they are in their cell', async () => {
    const api = await open()
    await ask()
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

  it('a rule that is not named in the count is not said to have given none: it may be newer, or be put to them since', async () => {
    const api = await open({
      [FILLS]: counts([{ id: 'rule-1', records: 120 }]),
      [APPLY]: ok({ operationId: 'op-1', types: [{ type: 'lift', changed: 4 }] }),
    })
    await ask()
    expect(said()).toContain('kayıtlar olabilir')
    expect(said()).not.toContain('120')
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
    expect(said()).toContain('Önce tablonun altındaki “kaydedilmedi” yazısına basıp')
    expect(status()).toContain('kaydedilmedi')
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
    await click(button('Vazgeç'))
    await pass(1)
    expect(api.calledWith(ROWS).length).toBeGreaterThan(before)
  })

  it('it has another number by now: it is asked of the one they had chosen', async () => {
    const renamed = { ...CHANGED.record, key: 'K-9', values: { rule_no: 'K-9', rate: '30' } }
    await open({ [DELETE]: fail(409, 'version_conflict', { record: renamed }) }, PLAIN)
    await ask()
    await yes()
    expect(dialog()?.querySelector('h2')?.textContent).toBe('K-3 silinsin mi?')
    expect(said()).toContain('K-3 siz bakarken değişti.')
    expect(said()).toContain('Kural no: K-3 → K-9')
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

  it('somebody else is signed in by now: it is asked who, and nothing is left on the page', async () => {
    const api = await open({ [DELETE]: fail(409, 'person_changed') })
    const before = api.calledWith(ME).length
    await ask()
    api.routes.set(ME, ok({ user: { ...user, id: 'another-person', displayName: 'Ece Deneme' } }))
    await yes()
    await pass(1)
    expect(api.calledWith(ME).length).toBeGreaterThan(before)
    expect(dialog()).toBeNull()
    expect(getContainer().textContent).not.toMatch(/silindi|silinmedi/)
  })

  it('and nobody can say who: they are told that nothing was deleted', async () => {
    const api = await open({ [DELETE]: fail(409, 'person_changed') })
    await ask()
    api.routes.set(ME, () => Promise.reject(new TypeError('Failed to fetch')))
    await yes()
    await pass(1)
    expect(said()).toContain('K-3 silinmedi')
    expect(said()).toContain('başka biri oturum açmış olabilir. Hiçbir şey silinmedi.')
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

  it('no answer: that is said; closed, the table shows what the server has', async () => {
    const api = await open({ [DELETE]: LOST, [READ]: LOST })
    await ask()
    await yes()
    await pass(1_500)
    expect(said()).toContain('Silinip silinmediği bilinmiyor')
    // it was deleted all the same
    api.routes.set(ROWS, rows(true, [1, 2]))
    api.routes.set(COUNT, ok({ count: 2, stamp: 'first' }))
    await click(button('Kapat'))
    expect(dialog()).not.toBeNull()
    await pass(HOLD_MS)
    await click(button('Kapat'))
    await pass(1)
    expect(status()).toContain('K-3 kaydının silinip silinmediği bilinmiyor, tabloya bakın.')
    expect(getContainer().querySelector('.undo-said')?.classList).toContain('is-to-look')
    expect(status()).toContain('2 kayıt')
    expect(getContainer().querySelector('.grid-body')?.textContent).not.toContain('K-3')
  })

  it('no answer, and it is gone: the same request says that it was they who deleted it', async () => {
    const api = await open({ [DELETE]: LOST })
    api.routes.set(READ, () => {
      api.routes.set(DELETE, DELETED)
      return fail(404, 'not_found')(null)
    })
    await ask()
    await yes()
    await pass(1_500)
    expect(dialog()).toBeNull()
    expect(status()).toContain('K-3 silindi.')
    expect(cell(2).closest('.grid-row')?.classList).toContain('is-deleted')
    button('Geri al, Ctrl+Z')
  })

  it('no answer, and it is still there: it says so, and "Geri al" does not say more than is known', async () => {
    const api = await open({ [DELETE]: LOST, [READ]: ok(record(3)) })
    await ask()
    await yes()
    await pass(1_500)
    expect(dialog()?.querySelector('h2')?.textContent).toBe('K-3 henüz silinmedi')
    expect(said()).toContain('Az önce bakıldığında kayıt duruyordu.')
    const before = api.calledWith(ROWS).length
    await pass(HOLD_MS)
    await click(button('Kapat'))
    await pass(1)
    expect(api.calledWith(ROWS).length).toBeGreaterThan(before)
    expect(status()).toContain('K-3 henüz silinmedi: cevap gelmedi')
    await click(button('Geri al, Ctrl+Z'))
    expect(status()).toContain('K-3 kaydının silinip silinmediği bilinmiyor, tabloya bakın.')
    expect(api.calls.some(({ key }) => key.endsWith('/revert'))).toBe(false)
  })
})

describe('they go to another page while it is on its way', () => {
  /** Something was written before; the answer is still to come when they are back. */
  async function leave(): Promise<{
    readonly api: FakeApi
    readonly answer: ReturnType<typeof gate>
  }> {
    const answer = gate()
    const saved = ok({ operationId: 'op-w', warnings: [], record: CHANGED.record })
    const api = await open({ [UPDATE]: saved, [DELETE]: answer.handler })
    await click(cell(2))
    await press('9')
    await press('Enter')
    await pass(1)
    await ask()
    await yes()
    await go(at('settings'))
    expect(getContainer().querySelector('.grid-panel')).toBeNull()
    return { api, answer }
  }
  const back = async (): Promise<void> => {
    await go(at('m/rules/rule_list'))
    await pass(OPEN_MS)
  }
  const undone = (api: FakeApi): readonly string[] =>
    api.calls.flatMap(({ key }) => (key.endsWith('/revert') ? [key] : []))

  it('it was refused: that is said when they come back', async () => {
    const { answer } = await leave()
    await answer.release(fail(403, 'forbidden'))
    await back()
    expect(status()).toContain('K-3 silinmedi. Nedenini görmek için yeniden silmeyi deneyin.')
  })

  it('it was deleted: "Geri al" brings that back, and not what was written before', async () => {
    const { api, answer } = await leave()
    await answer.release(DELETED)
    await back()
    expect(status()).toContain('K-3 silindi.')
    await click(button('Geri al, Ctrl+Z'))
    expect(undone(api)).toEqual([REVERT])
  })

  it('there is no answer yet, or never: "Geri al" does not go on to what was written before', async () => {
    const { api, answer } = await leave()
    await back()
    for (let press = 0; press < 3; press += 1) {
      expect(status()).toContain('K-3 siliniyor…')
      await click(button('Geri al, Ctrl+Z'))
    }
    await answer.release(LOST)
    api.routes.set(DELETE, LOST)
    api.routes.set(READ, LOST)
    await pass(3_000)
    await click(button('Geri al, Ctrl+Z'))
    expect(undone(api)).toEqual([])
    expect(status()).toContain('K-3 kaydının silinip silinmediği bilinmiyor, tabloya bakın.')
  })
})
