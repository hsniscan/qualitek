import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormDefinition } from '../form/types.ts'
import { AS_DEFINED } from '../grid/columns/arrangement.ts'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { messages } from '../messages.ts'
import { at, go, openShell, withMenu } from '../shell/test-support.ts'
import { OPEN_MS, WAIT_MS } from '../standing/standing-run.ts'
import { menuModule, named, PROJECT_1, type MenuFixture } from '../test/fixtures.ts'
import {
  button,
  click,
  fail,
  gate,
  ok,
  setupDom,
  type,
  user,
  type FakeApi,
  type Handler,
} from '../test/harness.tsx'
import { HOLD_MS } from '../ui/hold.ts'

// Over a table of rules: how many of the records that stand would change, "Uygula" and "Geri al" (decision 0030,
// section 5), in the page and from made-up answers. When what is sent is in standing/standing-run.test.ts.

const tr = messages.tr
const getContainer = setupDom()
layOutGrids()

const under = `/api/projects/${PROJECT_1}`
const [VIEW, LIFTS] = [`GET ${under}/views/rule_list`, `GET ${under}/views/lift_list`]
const [ROWS, UPDATE] = [
  `POST ${under}/records/lift_rule/query`,
  `POST ${under}/records/lift_rule/rule-1/update`,
]
const COUNT = `POST ${under}/records/lift_rule/count`
const LIFT_ROWS = `POST ${under}/records/lift/query`
const [FILLS, APPLY] = [`GET ${under}/fills/lift_rule`, `POST ${under}/fills/lift_rule/apply`]
const REVERT = `POST ${under}/operations/op-1/revert`

const MENU: MenuFixture = {
  disciplines: [],
  modules: [
    menuModule('rules', 'Kurallar', null, [
      { id: 'rule_list', type: 'grid', label: named('Kural listesi') },
      { id: 'lift_list', type: 'grid', label: named('Asansör listesi') },
    ]),
  ],
}
const text = (path: string, more: object = {}): object => ({
  ...{ path, label: named(path), name: named(path), type: 'text' },
  ...more,
})
const view = (more: object = {}): object => ({
  ...{ id: 'rule_list', stamp: 'first', person: user.id, recordType: 'lift_rule' },
  ...{ label: named('Kural listesi'), edit: 'inline', lists: {}, filters: [], saved: [] },
  ...{ waits: 'standing', form: null, arrangement: AS_DEFINED, sort: [] },
  columns: [text('rule_no'), text('rate', { write: { field: 'rate', required: false } })],
  ...more,
})
const FORM: FormDefinition = {
  ...{ recordType: 'lift_rule', recordLabel: named('Kural'), label: named('Kural ekle') },
  sections: [
    { fields: [{ path: 'rate', label: named('Oran'), rule: { type: 'text', required: false } }] },
  ],
  ...{ ranges: [], oneOf: [], sentence: null, lookups: [] },
}
const PUTS = { fills: true, appliesTo: [named('Lift')] }
const RULE = { id: 'rule-1', version: 1, key: 'K-1', closed: [], values: { rule_no: 'K-1' } }
const CAN = { delete: true, assign: false }
const rulesAt = (stamp: string, row: object = {}): Handler =>
  ok({
    rows: [{ ...RULE, ...row, can: { ...CAN, writable: 0 } }],
    ...{ hasMore: false, stamp, writableSets: [['rate']] },
  })
const rules = rulesAt('first')
const lifts = (rate: string): Handler =>
  ok({
    rows: [
      {
        id: 'lift-1',
        version: 1,
        key: null,
        closed: [],
        values: { lift_no: 'A1', lift_rate: rate },
      },
    ],
    ...{ hasMore: false, stamp: 'first' },
  })
const counts = (changes: number, kept = 0): Handler =>
  ok({ types: [{ type: 'lift', changes, kept, used: [] }], seen: `rules for ${String(changes)}` })

const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
const open = async (
  routes: Readonly<Record<string, Handler>> = {},
  more: object = PUTS,
): Promise<FakeApi> => {
  const api = await openShell(withMenu(MENU), {
    path: at('m/rules/rule_list'),
    routes: {
      ...{ [VIEW]: ok(view(more)), [ROWS]: rules, [FILLS]: counts(340, 12) },
      [COUNT]: ok({ count: 1, stamp: 'first' }),
      [`POST ${under}/records/lift/count`]: ok({ count: 1, stamp: 'first' }),
      [LIFTS]: ok(
        view({
          ...{ id: 'lift_list', recordType: 'lift', edit: 'none', waits: null },
          columns: [text('lift_no'), text('lift_rate')],
        }),
      ),
      [LIFT_ROWS]: lifts('eski'),
      [APPLY]: ok({ operationId: 'op-1', types: [{ type: 'lift', changed: 340 }] }),
      [REVERT]: ok({ operationId: 'op-2', reverted: 340, skipped: [] }),
      ...routes,
    },
  })
  await pass(OPEN_MS)
  if (said() !== tr.standing_counting) await pass(HOLD_MS)
  return api
}
const place = (): HTMLElement | null => getContainer().querySelector('.standing')
const said = (): string | undefined => place()?.querySelector('[role="status"]')?.textContent
const note = (): Element | null => getContainer().querySelector('[role="note"]')
const cells = (): readonly string[] =>
  [...getContainer().querySelectorAll('[role="gridcell"]')].map((one) => one.textContent)

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the strip over a table of rules', () => {
  it('says how many records would change, in the words of the definition', async () => {
    await open()
    expect(said()).toBe(
      'Bu kurallara göre 340 kayıt değişecek (Lift). Elle yazılmış 12 kayda dokunulmaz.',
    )
    expect(note()).toBeNull()
  })

  it('is for whoever puts them to the records: nobody else is told, and nothing is asked', async () => {
    const api = await open({}, {})
    expect(place()).toBeNull()
    expect(note()?.textContent).toBe(tr.table_waits_standing)
    expect(api.calls.filter(({ key }) => key.includes('/fills/'))).toEqual([])
  })

  it('keeps nobody waiting: the rows are there and are written in before it has counted', async () => {
    const count = gate()
    const api = await open({
      ...{ [FILLS]: count.handler },
      [UPDATE]: ok({
        ...{ operationId: 'w-1', warnings: [] },
        record: {
          ...{ ...RULE, version: 2, values: { rule_no: 'K-1', rate: '7' } },
          can: { ...CAN, writable: ['rate'] },
        },
      }),
    })
    expect(said()).toBe(tr.standing_counting)
    expect(cells()).toEqual(['K-1', ''])
    await writeRate('7')
    expect(api.calledWith(UPDATE)).toHaveLength(1)
    expect(cells()).toEqual(['K-1', '7'])
    await count.release(counts(340))
    // counted by the rule of before
    expect(said()).toBe(tr.standing_counting)
    await pass(WAIT_MS.quiet)
    await count.release(counts(2))
    expect(said()).toBe('Bu kurallara göre 2 kayıt değişecek (Lift).')
  })

  it('has nothing in it when nothing would change, and keeps its place: no row moves', async () => {
    await open({ [FILLS]: counts(0, 12) })
    expect(said()).toBe('')
    expect(place()?.className).toBe('standing')
    expect(place()?.querySelectorAll('button, .icon')).toHaveLength(0)
  })

  it('puts them to the records once, says how many, and undoes it', async () => {
    const api = await open()
    await click(button('Uygula'))
    // the second press of a double click
    await click(button('Geri al'))
    await pass(HOLD_MS)
    expect(api.calledWith(REVERT)).toEqual([])
    expect(api.calledWith(APPLY).map(({ body }) => body)).toEqual([
      { requestId: expect.any(String) as string, person: user.id, seen: 'rules for 340' },
    ])
    expect(said()).toBe('340 kayıt değişti.')
    await click(button('Geri al'))
    await pass(HOLD_MS)
    await pass(1)
    expect(api.calledWith(REVERT).map(({ body }) => body)).toEqual([
      { requestId: expect.any(String) as string, person: user.id },
    ])
    expect(said()).toContain('340 kayıt geri alındı. Bu kurallara göre 340 kayıt değişecek')
  })

  it('can be undone after a look at the records, until then it stands there', async () => {
    const api = await open()
    await click(button('Uygula'))
    await pass(HOLD_MS)
    api.routes.set(FILLS, counts(0))
    await go(at('m/rules/lift_list'))
    await pass(60_000)
    await go(at('m/rules/rule_list'))
    await pass(OPEN_MS + HOLD_MS)
    expect(said()).toBe('340 kayıt değişti.')
    await click(button('Geri al'))
    await pass(1)
    expect(api.calledWith(REVERT)).toHaveLength(1)
  })

  it('applies, not undoes, with "Uygula" where it stands beside "Geri al"', async () => {
    const api = await open()
    await click(button('Uygula'))
    await pass(HOLD_MS)
    api.routes.set(FILLS, counts(5))
    await go(at('m/rules/lift_list'))
    await go(at('m/rules/rule_list'))
    await pass(OPEN_MS + HOLD_MS)
    button('Geri al')
    await click(button('Uygula'))
    await pass(1)
    expect(api.calledWith(APPLY)).toHaveLength(2)
    expect(api.calledWith(REVERT)).toHaveLength(0)
  })

  it('shows the button that has just come as locked, does not give it the focus, and takes a held key once', async () => {
    const api = await open()
    const apply = button('Uygula')
    const key = (repeat: boolean, name = 'Enter'): boolean =>
      apply.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, repeat, bubbles: true, cancelable: true }),
      )
    expect([key(false), key(true), key(true, 'Tab')]).toEqual([true, false, true])
    apply.focus()
    await click(apply)
    await pass(1)
    const undo = button('Geri al')
    expect(undo.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(place())
    await click(undo)
    await pass(HOLD_MS)
    expect(api.calledWith(REVERT)).toHaveLength(0)
    expect(undo.getAttribute('aria-disabled')).toBeNull()
  })

  it('locks its button while it writes, and leaves the focus on it', async () => {
    const answer = gate()
    await open({ [APPLY]: answer.handler })
    const apply = button('Uygula')
    apply.focus()
    await click(apply)
    expect(said()).toBe(tr.standing_applying)
    expect(button('Uygula').getAttribute('aria-disabled')).toBe('true')
    await pass(3_000)
    expect(said()).toBe(tr.standing_applying_long)
    await answer.release(fail(409, 'rules_changed'))
    // the button is gone while it is counted
    expect(document.activeElement === place() || document.activeElement === apply).toBe(true)
    await pass(1)
    expect(said()).toContain(tr.standing_rules_changed)
  })

  it('goes on while the person looks at the records, whose old values do not stay', async () => {
    const answer = gate()
    const api = await open({ [APPLY]: answer.handler })
    await click(button('Uygula'))
    await go(at('m/rules/lift_list'))
    await pass(HOLD_MS)
    expect(cells()).toEqual(['A1', 'eski'])
    expect(place()).toBeNull()
    api.routes.set(LIFT_ROWS, lifts('yeni'))
    await answer.release(ok({ operationId: 'op-1', types: [{ type: 'lift', changed: 340 }] }))
    await pass(1)
    expect(cells()).toEqual(['A1', 'yeni'])
    await go(at('m/rules/rule_list'))
    await pass(OPEN_MS)
    expect(said()).toBe('340 kayıt değişti.')
  })

  it('is counted once for all that was added in the window, when it is closed', async () => {
    const api = await open(
      {
        [`POST ${under}/records/lift_rule/create`]: ok(
          { operationId: 'c', record: null, warnings: [] },
          201,
        ),
      },
      { ...PUTS, form: FORM },
    )
    await act(() => import('../form/RecordFormDialog.tsx'))
    await click(button('Kural ekle'))
    const rate = getContainer().querySelector<HTMLInputElement>('dialog input')
    if (rate === null) throw new Error('no box')
    type(rate, '5')
    await click(button('Kaydet'))
    await pass(1)
    expect(getContainer().querySelector('dialog')).toBeNull()
    expect(said()).toBe(tr.standing_counting)
    expect(api.calledWith(FILLS)).toHaveLength(1)
    await pass(WAIT_MS.quiet)
    expect(api.calledWith(FILLS)).toHaveLength(2)
  })
})

it('what was written just before is counted when the window over a rule is closed, not under it', async () => {
  const written = {
    ...{ ...RULE, version: 2, values: { rule_no: 'K-1', rate: '7' } },
    can: { ...CAN, writable: ['rate'] },
  }
  const api = await open(
    {
      [UPDATE]: ok({ operationId: 'w-1', warnings: [], record: written }),
      [`GET ${under}/records/lift_rule/rule-1`]: ok(written),
    },
    { ...PUTS, form: FORM },
  )
  await act(() => import('../form/changing.ts'))
  await act(() => import('../grid/row-menu/RowMenu.tsx'))
  await writeRate('7')
  expect(api.calledWith(FILLS)).toHaveLength(1)
  await click(button('Satır işlemleri'))
  await click(button('Değiştir'))
  await pass(20_000)
  expect(getContainer().querySelector('dialog h2')?.textContent).toBe('K-1: değiştir')
  expect(api.calledWith(FILLS)).toHaveLength(1)
  await click(button('Vazgeç'))
  await pass(WAIT_MS.quiet)
  expect(api.calledWith(FILLS)).toHaveLength(2)
})

/** Into the only cell that is written in, and out of it. */
async function writeRate(value: string): Promise<void> {
  const cell = getContainer().querySelector<HTMLElement>('.grid-body [data-column="1"]')
  if (cell === null) throw new Error('no cell')
  await click(cell)
  const press = async (key: string): Promise<void> => {
    act(() => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
    })
    await pass(1)
  }
  await press('Enter')
  typeInto(value)
  await press('Enter')
}

describe('Ctrl+Z after "Uygula"', () => {
  const written = (rate: string | null, version: number): object => ({
    ...{ ...RULE, version, values: { rule_no: 'K-1', rate } },
    can: { ...CAN, writable: ['rate'] },
  })
  const REVERT_CELL = `POST ${under}/operations/w-1/revert`
  const routes: Readonly<Record<string, Handler>> = {
    [UPDATE]: ok({ operationId: 'w-1', warnings: [], record: written('30', 2) }),
    [REVERT_CELL]: ok({ operationId: 'w-2', reverted: 1, skipped: [], record: written(null, 3) }),
  }
  const key = async (
    name: string,
    where: Element | null = document.activeElement,
  ): Promise<void> => {
    act(() => {
      const init = { key: name, ctrlKey: true, bubbles: true, cancelable: true }
      where?.dispatchEvent(new KeyboardEvent('keydown', init))
    })
    await pass(1)
  }
  const under_ = (): string =>
    [...getContainer().querySelectorAll('.undo-said > *')].map((one) => one.textContent).join('')
  const stepButtons = (): readonly string[] =>
    [...getContainer().querySelectorAll('.undo-button')].map((one) => one.textContent)
  const typedAndApplied = async (
    more: Readonly<Record<string, Handler>> = {},
  ): Promise<FakeApi> => {
    const api = await open({ ...routes, ...more })
    await writeRate('30')
    await pass(WAIT_MS.quiet + HOLD_MS)
    const apply = button('Uygula')
    apply.focus()
    await click(apply)
    await pass(1)
    return api
  }

  it('undoes that and not the rule, where the press was; the next one undoes the rule', async () => {
    const answer = gate()
    const api = await typedAndApplied({ [REVERT]: answer.handler })
    expect(document.activeElement).toBe(place())
    await key('z')
    expect(said()).toBe(tr.standing_undoing)
    expect(under_()).toBe('Kuralların değiştirdiği kayıtlar geri alınıyor…')
    await key('z')
    await key('y')
    expect([api.calledWith(REVERT).length, api.calledWith(REVERT_CELL).length]).toEqual([1, 0])
    await answer.release(ok({ operationId: 'op-2', reverted: 340, skipped: [] }))
    await pass(1)
    expect(said()).toContain('340 kayıt geri alındı.')
    expect(under_()).toBe('Kuralların değiştirdiği kayıtlar geri alındı.')
    expect(cells()).toEqual(['K-1', '30'])
    // a button would do nothing; the keys say where it is done
    expect(stepButtons()).toEqual(['Geri al'])
    await key('y')
    expect(under_()).toContain('üstteki “Uygula”ya basın.')
    await key('z')
    expect(api.calledWith(REVERT_CELL)).toHaveLength(1)
    expect(cells()).toEqual(['K-1', ''])
    expect([api.calledWith(APPLY).length, api.calledWith(REVERT).length]).toEqual([1, 1])
    expect(stepButtons()).toEqual(['Yinele'])
  })

  it('sends nobody to a strip that has gone with the right: nobody knows it, and then comes the rule', async () => {
    const api = await typedAndApplied({ [APPLY]: fail(500, 'unknown_error') })
    await pass(HOLD_MS)
    await key('z')
    expect(under_()).toContain('önce üstteki “Yeniden dene”ye basın.')
    api.routes.set(VIEW, ok(view({ stamp: 'second' })))
    api.routes.set(ROWS, rulesAt('second', { version: 2, values: { rule_no: 'K-1', rate: '30' } }))
    api.routes.set(COUNT, ok({ count: 1, stamp: 'second' }))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await pass(HOLD_MS)
    expect([place(), under_()]).toEqual([null, ''])
    const cell = getContainer().querySelector('.grid-body [data-column="1"]')
    await click(cell as HTMLElement)
    await key('z')
    expect(under_()).toBe(
      'Geri alınmadı. Kurallar uygulandı mı bilinmiyor; kayıtlarda kuralların doldurduğu değerlere bakın.',
    )
    expect(api.calledWith(REVERT_CELL)).toHaveLength(0)
    await key('z')
    expect([api.calledWith(REVERT).length, api.calledWith(REVERT_CELL).length]).toEqual([0, 1])
  })

  it('also in the table and by its button; and what the strip has undone is not undone again', async () => {
    const api = await typedAndApplied()
    await click(getContainer().querySelector('.grid-body [data-column="1"]') as HTMLElement)
    await key('z')
    expect([api.calledWith(REVERT).length, api.calledWith(REVERT_CELL).length]).toEqual([1, 0])
    await pass(HOLD_MS)
    const again = `POST ${under}/operations/op-3/revert`
    api.routes.set(APPLY, ok({ operationId: 'op-3', types: [{ type: 'lift', changed: 340 }] }))
    api.routes.set(again, ok({ operationId: 'op-4', reverted: 340, skipped: [] }))
    await click(button('Uygula'))
    await pass(HOLD_MS)
    const [inStrip] = [...(place()?.querySelectorAll('button') ?? [])]
    expect(inStrip?.textContent).toBe('Geri al')
    await click(inStrip as HTMLElement)
    await pass(1)
    expect([api.calledWith(again).length, api.calledWith(REVERT_CELL).length]).toEqual([1, 0])
    await click(getContainer().querySelector('.undo-button') as HTMLElement)
    await pass(1)
    expect([api.calledWith(again).length, api.calledWith(REVERT_CELL).length]).toEqual([1, 1])
  })

  it('is still for that after a look at another table, also where the answer came meanwhile', async () => {
    const answer = gate()
    const api = await typedAndApplied({ [APPLY]: answer.handler })
    await key('z')
    expect(under_()).toBe('Kurallar kayıtlara uygulanıyor; bitince geri alabilirsiniz.')
    await go(at('m/rules/lift_list'))
    await answer.release(ok({ operationId: 'op-1', types: [{ type: 'lift', changed: 340 }] }))
    await pass(1)
    await go(at('m/rules/rule_list'))
    await pass(OPEN_MS + HOLD_MS)
    await key('z', place())
    expect([api.calledWith(REVERT).length, api.calledWith(REVERT_CELL).length]).toEqual([1, 0])
  })

  it('a key that is held down is one press', async () => {
    const api = await typedAndApplied()
    const init = { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }
    act(() => {
      place()?.dispatchEvent(new KeyboardEvent('keydown', { ...init, repeat: true }))
    })
    await pass(1)
    expect(api.calledWith(REVERT)).toHaveLength(0)
  })
})
