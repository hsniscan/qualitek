import { describe, expect, it, vi } from 'vitest'
import type { RecentOperation, RecentRun } from '../api/operations-client.ts'
import { messages, translator } from '../messages.ts'
import { buttonIn, dialog, focusedText, openDialog, said } from '../people/test-support.ts'
import { projectOperationsPath } from '../routing/routing.ts'
import { menuLines, openShell } from '../shell/test-support.ts'
import { installedAnswer, PROJECT_1 } from '../test/fixtures.ts'
import { click, fail, networkDown, ok, setupDom, user } from '../test/harness.tsx'
import type { FakeApi, Handler } from '../test/harness.tsx'
import { operationName, operationStatus, countsText, undoneText } from './operation-text.ts'

// "Son işlemler" (decisions 0029 §6, 0034 §9): the rows, their states, and the button that undoes one.

const tr = messages.tr
const getContainer = setupDom()
const LIST = `GET /api/projects/${PROJECT_1}/operations?bulk=true&limit=20`
const uuid = (n: number): string => `0190a000-0000-7000-8000-${String(n).padStart(12, '0')}`
const revertOf = (n: number): string =>
  `POST /api/projects/${PROJECT_1}/operations/${uuid(n)}/revert`

const operation = (n: number, more: Partial<RecentOperation> = {}): RecentOperation => ({
  ...{ id: uuid(n), kind: 'bulk_edit', at: '2026-12-30T09:15:00.000Z', state: 'open' },
  actor: { id: uuid(900), name: 'Ada Örnek' },
  ...{ canRevert: true, records: 1412, import: null },
  ...more,
})
const run = (more: Partial<RecentRun> = {}): RecentRun => ({
  ...{ id: uuid(800), type: 'tile', status: 'done', isStale: false },
  ...{ canResume: false, canUndo: true, fileName: 'uydurma.xlsx' },
  counts: { planned: 5000, opened: 4000, changed: 900, refused: 12, texts: 3 },
  ...more,
})
const upload = (n: number, more: Partial<RecentRun> = {}): RecentOperation =>
  operation(n, { kind: 'import', state: 'not_revertible', canRevert: false, import: run(more) })
const page = (...operations: readonly RecentOperation[]): Handler => ok({ operations, next: null })

const open = (list: Handler, routes: Readonly<Record<string, Handler>> = {}): Promise<FakeApi> =>
  openShell(installedAnswer(), {
    path: projectOperationsPath(PROJECT_1),
    routes: { [LIST]: list, ...routes },
  })
const rows = (): readonly HTMLElement[] => [
  ...getContainer().querySelectorAll<HTMLElement>('.operation-row'),
]
const rowAt = (n: number): HTMLElement => {
  const row = rows()[n]
  if (row === undefined) throw new Error('no such row')
  return row
}
const undoButtons = (): readonly boolean[] =>
  rows().map((row) => [...row.querySelectorAll('button')].length > 0)

describe('the list', () => {
  it('says who did what, when and with how many records', async () => {
    await open(
      page(
        upload(5),
        operation(4, { kind: 'rule_apply', actor: { other: true }, records: 1 }),
        operation(3, { kind: 'revert', actor: null }),
        operation(2, { state: 'reverted', canRevert: false }),
      ),
    )
    const [first, second, third, last] = rows().map((row) => row.textContent)
    expect(first).toContain('Excel yüklemesi: uydurma.xlsx')
    for (const text of ['Ada Örnek', '4.000 yeni', '900 değişen', '12 yazılmayan', 'Bitti'])
      expect(first).toContain(text)
    expect(second).toContain(tr.operation_by_other)
    expect(second).toContain('1 kayıt')
    expect(third).toContain(tr.operation_by_nobody)
    expect(third).toContain('1.412 kayıt')
    expect(last).toContain(tr.operation_reverted)
    // an upload has buttons of its own, which come late; what was undone has none, nor has the undoing, though the server would do it
    await vi.waitFor(() => {
      expect(undoButtons()).toEqual([true, true, false, false])
    })
    expect(menuLines()).toContain(tr.operations_heading)
  })

  it('says that there is nothing, and lets a failed reading be repeated', async () => {
    const api = await open(networkDown)
    expect(getContainer().textContent).toContain(tr.error_network_error)
    api.routes.set(LIST, page())
    await click(buttonIn(getContainer(), tr.retry))
    expect(getContainer().textContent).toContain(tr.operations_none)
  })

  it('goes on with the older ones, below those that are there', async () => {
    const more = `${LIST}&before=${uuid(9)}`
    const api = await open(ok({ operations: [operation(9)], next: uuid(9) }), {
      [more]: page(operation(8)),
    })
    await click(buttonIn(getContainer(), tr.operations_older))
    expect(rows()).toHaveLength(2)
    expect(api.calledWith(more)).toHaveLength(1)
    expect(getContainer().textContent).not.toContain(tr.operations_older)
    // what is on the page already is not asked again
    expect(api.calledWith(LIST)).toHaveLength(1)
  })

  it('keeps what is there when the older ones cannot be read, and asks for them again', async () => {
    const more = `${LIST}&before=${uuid(9)}`
    const api = await open(ok({ operations: [operation(9)], next: uuid(9) }), {
      [more]: networkDown,
    })
    await click(buttonIn(getContainer(), tr.operations_older))
    expect(rows()).toHaveLength(1)
    expect(getContainer().textContent).toContain(tr.error_network_error)
    api.routes.set(more, page(operation(8)))
    await click(buttonIn(getContainer(), tr.operations_older))
    expect(rows()).toHaveLength(2)
    expect(getContainer().textContent).not.toContain(tr.error_network_error)
    expect(api.calledWith(LIST)).toHaveLength(1)
  })
})

describe('undoing one', () => {
  const UNDONE = { operationId: uuid(700), reverted: 1410, skipped: [] }

  it('asks first, then says what came of it and shows the new list', async () => {
    const kept = (id: number, code: string): object => ({
      ...{ type: 'tile', id: uuid(id), key: null, code, whole: false, fields: [] },
    })
    const answer = {
      ...UNDONE,
      skipped: [kept(1, 'changed'), kept(1, 'invalid'), kept(2, 'changed')],
    }
    const api = await open(page(operation(2)), { [revertOf(2)]: ok(answer) })
    await click(buttonIn(rowAt(0), tr.operation_undo))
    expect(openDialog().textContent).toContain(tr.operation_undo_text)
    expect(api.calledWith(revertOf(2))).toHaveLength(0)
    api.routes.set(
      LIST,
      page(operation(3, { kind: 'revert' }), operation(2, { state: 'reverted', canRevert: false })),
    )
    await click(buttonIn(openDialog(), tr.operation_undo))
    const [sent] = api.calledWith(revertOf(2))
    expect(sent?.body).toMatchObject({ person: user.id })
    expect(dialog()).toBeNull()
    expect(said()).toContain('1.410 kayıt geri alındı.')
    // one record that stays for two reasons is one record
    expect(said()).toContain('2 kayıt bütünüyle geri alınmadı')
    expect(rows()).toHaveLength(2)
    expect(focusedText()).toBe(tr.operations_list_heading)
  })

  it('says which one it is about, as its row does', async () => {
    await open(page(operation(3, { records: 7 }), operation(2, { actor: { other: true } })))
    for (const [n, who, count] of [
      [0, 'Ada Örnek', '7 kayıt'],
      [1, tr.operation_by_other, '1.412 kayıt'],
    ] as const) {
      const facts = rowAt(n).querySelector('.item-row-detail')?.textContent ?? ''
      for (const text of [who, count, '2026']) expect(facts).toContain(text)
      await click(buttonIn(rowAt(n), tr.operation_undo))
      expect(openDialog().textContent).toContain(tr.operation_bulk_edit)
      expect(openDialog().textContent).toContain(facts)
      await click(buttonIn(openDialog(), tr.cancel))
    }
  })

  it('shows every row once when older ones had been read, with what they are now', async () => {
    const first = `${LIST}&before=${uuid(9)}`
    const api = await open(ok({ operations: [operation(9)], next: uuid(9) }), {
      [first]: page(operation(8), operation(7)),
      [revertOf(8)]: ok(UNDONE),
    })
    await click(buttonIn(getContainer(), tr.operations_older))
    await click(buttonIn(rowAt(1), tr.operation_undo))
    // the undoing stands on top and has moved the others
    const undone = operation(8, { state: 'reverted', canRevert: false })
    api.routes.set(LIST, ok({ operations: [operation(10, { kind: 'revert' })], next: uuid(10) }))
    api.routes.set(
      `${LIST}&before=${uuid(10)}`,
      ok({ operations: [operation(9), undone], next: uuid(8) }),
    )
    await click(buttonIn(openDialog(), tr.operation_undo))
    expect(rows()).toHaveLength(3)
    expect(rowAt(2).textContent).toContain(tr.operation_reverted)
    api.routes.set(`${LIST}&before=${uuid(8)}`, page(operation(7)))
    await click(buttonIn(getContainer(), tr.operations_older))
    expect(rows()).toHaveLength(4)
  })

  it('asks for the same undoing again when the answer was lost', async () => {
    const api = await open(page(operation(2)), { [revertOf(2)]: networkDown })
    await click(buttonIn(rowAt(0), tr.operation_undo))
    await click(buttonIn(openDialog(), tr.operation_undo))
    expect(openDialog().textContent).toContain(tr.error_network_error)
    api.routes.set(revertOf(2), ok({ ...UNDONE, replayed: true }))
    await click(buttonIn(openDialog(), tr.operation_undo))
    const ids = api
      .calledWith(revertOf(2))
      .map(({ body }) => (body as { requestId: string }).requestId)
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(1)
    expect(said()).toBe(tr.operation_undone_lost)
  })

  it.each([
    ['already_reverted', 409, tr.operation_already_reverted],
    ['not_found', 404, tr.operation_not_open],
    ['forbidden', 403, tr.operation_forbidden],
    ['record_linked', 409, tr.operation_linked],
  ] as const)(
    'says why it cannot be: %s, and offers no second press',
    async (code, status, text) => {
      await open(page(operation(2)), { [revertOf(2)]: fail(status, code) })
      await click(buttonIn(rowAt(0), tr.operation_undo))
      await click(buttonIn(openDialog(), tr.operation_undo))
      expect(openDialog().textContent).toContain(text)
      expect([...openDialog().querySelectorAll('button')].map((b) => b.textContent)).toEqual([
        tr.operation_close,
      ])
    },
  )
})

describe('the words of an upload', () => {
  const [t, en] = [translator('tr'), translator('en')]
  it.each([
    ['writing', false, tr.operation_run_writing],
    ['writing', true, tr.operation_run_half],
    ['done', false, tr.operation_run_done],
    ['stopped', true, tr.operation_run_stopped],
    ['undoing', false, tr.operation_run_undoing],
    ['undoing', true, tr.operation_run_undoing_half],
    ['undone', false, tr.operation_reverted],
  ] as const)('%s, stale %s', (status, isStale, text) => {
    // whatever is said of the operation: one half undone has a revert as well
    const half = { ...upload(1, { status, isStale }), state: 'reverted' }
    expect(operationStatus(half, t)?.text).toBe(text)
  })

  it('has no file name and no size of the file for whoever is not told them', () => {
    const theirs = upload(1, { fileName: null, counts: null })
    expect(operationName(theirs, t)).toBe(tr.operation_import)
    expect(countsText({ ...theirs, records: 7 }, { t, locale: 'tr' })).toBe('7 kayıt')
  })

  it('tells the size of the file to whoever may undo it without being told its name', () => {
    const theirs = upload(1, { fileName: null, status: 'undoing' })
    expect(operationName(theirs, t)).toBe(tr.operation_import)
    expect(countsText({ ...theirs, records: 7 }, { t, locale: 'tr' })).toContain('4.000')
  })

  it('says of one that stopped how far it came, in both languages', () => {
    const half = upload(1, { status: 'writing', isStale: true })
    expect(countsText(half, { t, locale: 'tr' })).toBe('4.900 / 5.000 yazıldı')
    expect(countsText(half, { t: en, locale: 'en' })).toBe('4,900 / 5,000 written')
    const counts = { planned: 0, opened: 0, changed: 0, refused: 0, texts: 0 }
    const nothing = upload(1, { status: 'writing', isStale: true, counts })
    expect(countsText(nothing, { t, locale: 'tr' })).toBe('yalnız taraf açıldı, kayıt yazılmadı')
    expect(operationStatus(nothing, t)?.text).toBe('Yarım kaldı')
  })

  it('says that nothing was undone where everything stays', () => {
    const nothing = { operationId: null, reverted: 0, skipped: [] }
    expect(undoneText(nothing, { t, locale: 'tr' })).toBe(tr.operation_undone_none)
  })
})
