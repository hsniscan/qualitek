import { act } from 'react'
import { expect, it, vi } from 'vitest'
import { layOutGrids } from '../../grid/test-support.tsx'
import {
  COUNT,
  liftId,
  liftServer,
  openLifts,
  settle as drawn,
  under,
  VIEW,
} from '../../modules/test-lifts.ts'
import { installDialogDouble } from '../../test/dialog-double.ts'
import { named } from '../../test/fixtures.ts'
import {
  button,
  click,
  fail,
  ok,
  setupDom,
  type,
  type FakeApi,
  type Handler,
} from '../../test/harness.tsx'
import { HOLD_MS } from '../../ui/hold.ts'

// "Bağla" in the list "Yüklemeden kalanlar" (decision 0034 §4a), over a table of lifts, of which the program has never
// heard: each has a keeper, and some say K-1, whom the program did not know.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()
installDialogDouble()

const TEXTS = `GET ${under}/records/lift/texts`
const CHECK = `POST ${under}/records/lift/texts/bind/check`
const BIND = `POST ${under}/records/lift/texts/bind`
const OPTIONS = `POST ${under}/records/lift/options`
const REVERT = `POST ${under}/operations/op-9/revert`
const NORTH = { id: '33333333-3333-4333-8333-000000000001', name: 'Kuzey' }
const SOUTH = { id: '33333333-3333-4333-8333-000000000002', name: 'Güney' }

const keeper = (n: number, more: object = {}): object => ({
  ...{ id: `k${String(n)}`, version: 2, label: `K-${String(n)}`, party: NORTH, otherParty: false },
  ...more,
})
const group = (more: object = {}): object => ({
  ...{ kind: 'undefined', path: 'keeper', text: 'K-1', count: 3, party: NORTH },
  ...more,
})
interface World {
  readonly groups?: readonly object[]
  /** Of the column of the keeper. */
  readonly path?: string
  readonly write?: object | null
  readonly candidates?: readonly object[]
  /** Of the whole answer. */
  readonly check?: object
  readonly routes?: Readonly<Record<string, Handler>>
  /** What "Bağla" of the line is called. */
  readonly line?: string
}
const ITEMS = [0, 1, 2].map((n) => ({ id: liftId(n), version: 1 }))

const settle = async (): Promise<void> => {
  for (let i = 0; i < 3; i += 1) {
    await drawn()
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  }
}
/** Until nobody is kept from pressing. */
const held = async (): Promise<void> => {
  await act(() => new Promise((resolve) => setTimeout(resolve, HOLD_MS + 20)))
}
async function open(world: World = {}): Promise<FakeApi> {
  const server = liftServer()
  const { candidates = [keeper(1)], check = {}, groups = [group()], path = 'keeper' } = world
  const { write = { field: 'keeper', required: false, link: true } } = world
  const column = {
    ...{ path, label: named('Keeper'), name: named('Keeper'), type: 'link' },
    ...(write === null ? {} : { write }),
  }
  const [count, view] = [server.routes[COUNT], server.routes[VIEW]]
  const api = await openLifts(server, undefined, {
    [VIEW]: async (body) => {
      const said = (await (await view?.(body))?.json()) as {
        readonly data: { readonly columns: readonly object[] }
      }
      const { data } = said
      return ok({ ...data, texts: true, columns: [...data.columns, column] })(body)
    },
    [TEXTS]: ok({ groups, more: false, stamp: server.stamp }),
    [CHECK]: ok({
      ...{ candidates, more: false, seen: 3, total: 3, items: ITEMS, stamp: server.stamp },
      ...check,
    }),
    [BIND]: ok({ operationId: 'op-9', written: 3, skipped: [] }),
    [COUNT]: (body) => count?.(body) ?? new Response(null, { status: 500 }),
    [OPTIONS]: ok({
      ...{ options: [{ id: 'k7', label: 'K-7' }], hasMore: false, stamp: server.stamp },
    }),
    [REVERT]: ok({ operationId: 'op-10', reverted: 3, skipped: [], record: null }),
    ...world.routes,
  })
  await settle()
  await click(button('Listeyi aç'))
  await settle()
  return api
}
const LINE = 'Keeper, K-1: hepsini bir kayda bağla, Kuzey'
const byLabel = (label: string): HTMLButtonElement | null =>
  document.querySelector(`button[aria-label="${label}"]`)
async function begin(world: World = {}): Promise<FakeApi> {
  const api = await open(world)
  await click(byLabel(world.line ?? LINE) as HTMLButtonElement)
  await vi.waitFor(() => {
    expect(dialog()).not.toContain('Kayıtlar aranıyor')
    expect(dialog()).toContain('yazan hücreleri bağla')
  })
  await settle()
  return api
}
const dialog = (): string => document.querySelector('.texts-dialog')?.textContent ?? ''
const radios = (): HTMLInputElement[] => [
  ...document.querySelectorAll<HTMLInputElement>('.bind-choices input'),
]
const inDialog = (name: string): HTMLButtonElement =>
  [...document.querySelectorAll<HTMLButtonElement>('.texts-dialog button')].find(
    ({ textContent }) => textContent === name,
  ) as HTMLButtonElement
const go = (): HTMLButtonElement => button('3 hücreyi bağla')
const sent = (api: FakeApi): readonly unknown[] => api.calledWith(BIND).map(({ body }) => body)

it('links all cells of a line to the only record of that number, and undoes it', async () => {
  const api = await begin()
  expect(document.querySelectorAll('dialog')).toHaveLength(1)
  expect(dialog()).toContain('“K-1” yazan hücreleri bağla')
  expect(dialog()).toContain('Keeper, Kuzey, 3 hücre')
  expect(api.calledWith(CHECK)[0]?.body).toEqual({ path: 'keeper', text: 'K-1', party: NORTH.id })
  expect(radios().map(({ checked }) => checked)).toEqual([true])
  // A press that was meant for the button before is not taken.
  await click(go())
  expect(sent(api)).toEqual([])
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toEqual([
    {
      ...{ requestId: expect.any(String) as string, person: expect.any(String) as string },
      ...{ path: 'keeper', text: 'K-1', party: NORTH.id },
      ...{ target: { id: 'k1', version: 2 }, items: ITEMS },
    },
  ])
  expect(dialog()).toContain('3 hücre bağlandı.')
  expect(dialog()).toContain('Bağlandığı kayıt: K-1, Kuzey.')
  expect(document.activeElement?.textContent).toBe('Bağlama bitti')
  await held()
  await click(inDialog('Geri al'))
  await settle()
  expect(api.calledWith(REVERT)).toHaveLength(1)
  expect(dialog()).toContain('3 hücreye eski yazısı döndü.')
  await held()
  const before = api.calledWith(TEXTS).length
  await click(button('Listeye dön'))
  await settle()
  expect(dialog()).toContain('Yüklemeden kalanlar')
  expect(before).toBeGreaterThan(1)
})

it('chooses none of two by itself', async () => {
  const api = await begin({ candidates: [keeper(1), keeper(2, { party: null })] })
  expect(radios().map(({ checked }) => checked)).toEqual([false, false])
  await held()
  expect(go().getAttribute('aria-disabled')).toBe('true')
  await click(go())
  expect(sent(api)).toEqual([])
  await click(radios()[1] as HTMLInputElement)
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toMatchObject([{ target: { id: 'k2', version: 2 } }])
})

it('does not choose the only one that is given when there are more', async () => {
  await begin({ check: { more: true } })
  expect(radios().map(({ checked }) => checked)).toEqual([false])
  expect(dialog()).toContain('Aynı numarayla başka kayıtlar da var.')
})

it('warns of a record of another company, does not choose it, and links it when it is chosen', async () => {
  const api = await begin({ candidates: [keeper(1, { party: SOUTH, otherParty: true })] })
  const [only] = radios()
  expect(only?.checked).toBe(false)
  const warning = document.getElementById(only?.getAttribute('aria-describedby') ?? '')
  expect(warning?.textContent).toBe(
    'Bu Keeper Güney firmasının, Asansör listesi kayıtları Kuzey firmasının.',
  )
  await click(only as HTMLInputElement)
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toHaveLength(1)
})

it('looks for another record, and asks the server of it before it is linked', async () => {
  const other = { ...{ candidates: [keeper(7)], more: false, seen: 3, total: 3, items: ITEMS } }
  const api = await begin({
    routes: {
      [CHECK]: (body) =>
        ok({
          ...other,
          ...((body as { target?: string }).target === undefined ? { candidates: [] } : {}),
          stamp: 'first',
        })(body),
    },
  })
  expect(dialog()).toContain('Bu numarayla bir kayıt yok')
  await click(button('Başka kayıt seç'))
  await act(() => new Promise((resolve) => setTimeout(resolve, 250)))
  await settle()
  expect(api.calledWith(OPTIONS).at(-1)?.body).toEqual({
    field: 'keeper',
    for: 'write',
    search: '',
  })
  await click(document.querySelector('.bind-found') as HTMLButtonElement)
  await settle()
  expect(api.calledWith(CHECK).at(-1)?.body).toMatchObject({ target: 'k7' })
  expect(radios().map(({ checked }) => checked)).toEqual([true])
  expect(document.activeElement).toBe(radios()[0])
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toMatchObject([{ target: { id: 'k7', version: 2 } }])
})

it('asks before a part of the text goes that is not the number of the record, and of each record anew', async () => {
  const text = 'K-1/K-9'
  const api = await begin({
    groups: [group({ text })],
    line: `Keeper, ${text}: hepsini bir kayda bağla, Kuzey`,
    candidates: [keeper(1, { leaves: ['K-9'] }), keeper(2, { leaves: [text] }), keeper(3)],
  })
  const agree = (): HTMLInputElement | null =>
    document.querySelector<HTMLInputElement>('.bind-leaves input')
  expect(agree()).toBeNull()
  await click(radios()[0] as HTMLInputElement)
  await held()
  expect(dialog()).toContain('Hücrelerde “K-9” da yazıyor. Bağlanınca bu yazı kalkar.')
  expect(go().getAttribute('aria-disabled')).toBe('true')
  await click(go())
  expect(sent(api)).toEqual([])
  await click(agree() as HTMLInputElement)
  await held()
  expect(go().getAttribute('aria-disabled')).toBe('false')
  // What was said of one record is not said of another.
  await click(radios()[1] as HTMLInputElement)
  await held()
  expect(dialog()).toContain(`“${text}” da yazıyor`)
  expect(agree()?.checked).toBe(false)
  expect(go().getAttribute('aria-disabled')).toBe('true')
  await click(agree() as HTMLInputElement)
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toMatchObject([{ text, target: { id: 'k2' }, drops: text }])
})

it('asks nothing where the number is all the text says', async () => {
  const api = await begin()
  expect(document.querySelector('.bind-leaves')).toBeNull()
  await held()
  await click(go())
  await settle()
  expect(sent(api)[0]).not.toHaveProperty('drops')
})

it('sends what a place of a link was called', async () => {
  const path = 'keeper[1]'
  const api = await begin({
    ...{ path, groups: [group({ path })] },
    write: { field: 'keeper', required: false, link: true, slot: 1 },
  })
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toMatchObject([{ path, name: named('Keeper') }])
})

it.each([
  [{ total: 0, seen: 0, items: [] }, 'Bu hücreler bu arada düzelmiş.'],
  [{ total: 0, seen: 3, items: [] }, 'Bu kayıtları değiştirme hakkınız yok.'],
  [{ stamp: 'another' }, 'Tablo bu arada değişti.'],
])('says why nothing can be linked: %j', async (check, said) => {
  await begin({ check })
  expect(dialog()).toContain(said)
  expect(dialog()).not.toContain('hücreyi bağla')
})

it('says that not all are linked at once', async () => {
  await begin({ check: { total: 12_000 } })
  expect(dialog()).toContain('Bir seferde en çok 3 hücre bağlanır, kalanı listede durur.')
  expect(go()).toBeDefined()
})

it('can be tried again when the question had no answer', async () => {
  let isDown = true
  await begin({
    routes: {
      [CHECK]: (body) =>
        isDown
          ? fail(500, 'internal_error')(body)
          : ok({
              ...{ candidates: [keeper(1)], more: false, seen: 3, total: 3, items: ITEMS },
              stamp: 'first',
            })(body),
    },
  })
  expect(dialog()).toContain('Kayıtlar okunamadı.')
  isDown = false
  await click(button('Yeniden dene'))
  await settle()
  expect(radios()).toHaveLength(1)
})

const searched = async (): Promise<void> => {
  await click(button('Başka kayıt seç'))
  await act(() => new Promise((resolve) => setTimeout(resolve, 250)))
  await settle()
  await click(document.querySelector('.bind-found') as HTMLButtonElement)
  await settle()
}
const ANSWER = { candidates: [keeper(1)], more: false, seen: 3, total: 3, items: ITEMS }
const isSearched = (body: unknown): boolean =>
  (body as { readonly target?: string }).target !== undefined

it('a second press on "try again" links nothing to the record they had turned from', async () => {
  const api = await begin({
    routes: {
      [CHECK]: (body) =>
        isSearched(body)
          ? fail(500, 'internal_error')(body)
          : ok({ ...ANSWER, stamp: 'first' })(body),
    },
  })
  await searched()
  expect(dialog()).toContain('Kayıtlar okunamadı.')
  await held()
  await click(button('Yeniden dene'))
  await settle()
  expect(radios().map(({ checked }) => checked)).toEqual([true])
  await click(go())
  await settle()
  expect(sent(api)).toEqual([])
})

it('a late answer does not take the place of what was chosen after it', async () => {
  let late = (): void => undefined
  await begin({
    candidates: [keeper(1), keeper(2)],
    routes: {
      [CHECK]: (body) =>
        isSearched(body)
          ? new Promise((resolve) => {
              late = () => {
                resolve(ok({ ...ANSWER, candidates: [keeper(7)], stamp: 'first' })(body))
              }
            })
          : ok({ ...ANSWER, candidates: [keeper(1), keeper(2)], stamp: 'first' })(body),
    },
  })
  await searched()
  await click(radios()[1] as HTMLInputElement)
  late()
  await settle()
  expect(radios().map(({ checked }) => checked)).toEqual([false, true])
})

it('says the company once where the number has it', async () => {
  await begin({ candidates: [keeper(1, { label: 'K-1 / Kuzey' })] })
  await held()
  await click(go())
  await settle()
  expect(dialog()).toContain('Bağlandığı kayıt: K-1 / Kuzey.')
})

it('says how many were not linked, and why', async () => {
  const skipped = ['version_conflict', 'forbidden'].map((code, n) => ({
    ...{ id: liftId(n), code, fields: [] },
  }))
  await begin({ routes: { [BIND]: ok({ operationId: 'op-9', written: 1, skipped }) } })
  await held()
  await click(go())
  await settle()
  expect(dialog()).toContain('1 hücre bağlandı.')
  expect(dialog()).toContain('2 hücre bağlanmadı: bu arada değişmiş 1, değiştirme hakkınız yok 1.')
})

it('says that nothing was linked when the record is another one by now, and not after a lost answer', async () => {
  await begin({ routes: { [BIND]: fail(409, 'target_changed') } })
  await held()
  await click(go())
  await settle()
  expect(dialog()).toContain('Hiçbir hücre bağlanmadı.')
  expect(dialog()).toContain('Seçtiğiniz kayıt bu arada değişti.')
  expect(dialog()).not.toContain('Son işlemler')
})

it('sends to the recent operations when an answer was lost before that', async () => {
  let calls = 0
  await begin({
    routes: {
      [BIND]: (body) => {
        calls += 1
        if (calls === 1) return Promise.reject(new TypeError('Failed to fetch'))
        return fail(409, 'target_changed')(body)
      },
    },
  })
  await held()
  await click(go())
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
  await settle()
  expect(calls).toBe(2)
  expect(dialog()).not.toContain('Hiçbir hücre bağlanmadı')
  expect(dialog()).toContain('“Son işlemler” sayfasına bakın')
})

it('is not left by Escape while it writes, and is otherwise', async () => {
  let answer = (): void => undefined
  const bound = ok({ operationId: 'op-9', written: 3, skipped: [] })
  await begin({
    routes: {
      [BIND]: (body) =>
        new Promise((resolve) => {
          answer = () => {
            resolve(bound(body))
          }
        }),
    },
  })
  await held()
  await click(go())
  const escape = (): void => {
    act(() => {
      document
        .querySelector('dialog')
        ?.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }))
    })
  }
  escape()
  expect(document.querySelector('[role="progressbar"]')).not.toBeNull()
  answer()
  await settle()
  expect(dialog()).toContain('3 hücre bağlandı.')
  escape()
  await settle()
  expect(dialog()).toContain('Yüklemeden kalanlar')
})

it('says with Ctrl+Z where the linking is undone', async () => {
  await begin()
  await held()
  await click(go())
  await settle()
  await held()
  await click(button('Listeye dön'))
  await click(button('Tabloya dön'))
  await settle()
  await click(button('Geri al'))
  await settle()
  expect(document.body.textContent).toContain('Son yaptığınız toplu bağlama')
})

it('is offered only where the text names a record and this person writes the column', async () => {
  await open({
    groups: [group(), group({ kind: 'unfit', text: 'K-2' }), group({ path: 'gone', text: 'K-3' })],
  })
  const all = [...document.querySelectorAll('.texts-table button')]
  expect(all.filter((one) => one.textContent === 'Bağla')).toHaveLength(1)
})

it('is not offered in a column that is only read', async () => {
  await open({ write: null })
  expect(dialog()).toContain('K-1')
  expect(dialog()).not.toContain('Bağla')
})

// The record of the number is opened from the window, which then asks anew (8-12c).
const CREATE = `POST ${under}/records/keeper/create`
const FIRMS = `POST ${under}/records/keeper/options`
const formField = (path: string, label: string, rule: object): object => ({
  ...{ path, label: named(label), rule: { required: false, ...rule } },
})
const opensWith = (more: object = {}): object => ({
  ...{ type: 'keeper', label: named('Bakıcı'), owner: 'firm' },
  number: formField('keeper_no', 'Bakıcı no', { type: 'text', required: true, max: 40 }),
  form: {
    ...{ recordType: 'keeper', recordLabel: named('Bakıcı'), label: named('Bakıcı') },
    sections: [{ fields: [formField('firm', 'Firma', { type: 'party' })] }],
    ...{ ranges: [], oneOf: [], sentence: null, lookups: [] },
  },
  ...more,
})
interface Made {
  readonly id: string
  readonly values: Readonly<Record<string, unknown>>
}
/** A server on which a keeper can be opened; `asNow`: the candidates once one is. */
function opener(asNow: (made: Made) => readonly object[], more: object = {}): World {
  let made: Made | null = null
  return {
    routes: {
      [CHECK]: (body) => {
        const { target } = body as { readonly target?: string }
        const own = made === null ? [] : asNow(made)
        const isAsked = (one: object): boolean => (one as { readonly id: string }).id === target
        return ok({
          ...{ more: false, seen: 3, total: 3, items: ITEMS, stamp: 'first', opens: opensWith() },
          candidates: target === undefined ? own : [keeper(7, { id: made?.id })].filter(isAsked),
          ...more,
        })(body)
      },
      [FIRMS]: ok({
        options: [NORTH, SOUTH].map(({ id, name }) => ({ id, label: name })),
        ...{ hasMore: false, stamp: 'first' },
      }),
      [CREATE]: (body) => {
        made = body as Made
        return ok({ operationId: 'op-3', record: null, warnings: [], stamp: 'first' }, 201)(body)
      },
    },
  }
}
const AS_ONE = ({ id }: Made): readonly object[] => [keeper(1, { id })]
const OPEN = 'Bakıcı olarak aç'
const form = (): HTMLElement | null => document.querySelector('.form-dialog')
const numberBox = (): HTMLInputElement =>
  form()?.querySelector('input[type="text"]') as HTMLInputElement
const openForm = async (): Promise<void> => {
  await click(inDialog(OPEN))
  await settle()
  await held()
}
const inForm = (name: string): HTMLButtonElement =>
  [...(form()?.querySelectorAll('button') ?? [])].find(
    ({ textContent }) => textContent === name,
  ) as HTMLButtonElement
const escapeFrom = async (window: Element | null): Promise<void> => {
  act(() => {
    window?.dispatchEvent(new Event('cancel', { bubbles: false, cancelable: true }))
  })
  await settle()
}

it('opens the record with the number and the company of the cells, and links only when told to', async () => {
  const api = await begin(opener(AS_ONE))
  expect(dialog()).toContain('Kaydı buradan açabilir')
  await openForm()
  expect(form()?.querySelector('h2')?.textContent).toBe('Yeni Bakıcı')
  expect(numberBox().value).toBe('K-1')
  expect(form()?.textContent).toContain('ayrı ayrı geri alınır')
  await click(inForm('Aç'))
  await settle()
  expect(api.calledWith(CREATE).map(({ body }) => body)).toMatchObject([
    { values: { keeper_no: 'K-1', firm: NORTH.id }, columns: [] },
  ])
  expect(form()).toBeNull()
  expect(api.calledWith(CHECK)).toHaveLength(2)
  expect(radios().map(({ checked }) => checked)).toEqual([true])
  expect(document.activeElement?.textContent).toBe('“K-1” yazan hücreleri bağla')
  // It is there now: no other one is opened beside it.
  expect(inDialog(OPEN)).toBeUndefined()
  await click(go())
  expect(sent(api)).toEqual([])
  await held()
  await click(go())
  await settle()
  expect(sent(api)).toHaveLength(1)
})

it('is not opened by whoever may not', async () => {
  const api = await begin({ candidates: [] })
  expect(dialog()).toContain('Kaydı kendi tablosunda açıp')
  expect(inDialog(OPEN)).toBeUndefined()
  expect(api.calledWith(CHECK)).toHaveLength(1)
})

it('is not opened from a text with several numbers', async () => {
  const text = 'K-1/K-9'
  await begin({
    ...opener(AS_ONE),
    groups: [group({ text })],
    line: `Keeper, ${text}: hepsini bir kayda bağla, Kuzey`,
  })
  expect(dialog()).toContain('Kaydı kendi tablosunda açıp')
  expect(inDialog(OPEN)).toBeUndefined()
})

it.each([
  ['the one that is meant is there', [keeper(1)], false, false],
  ['there are more than are shown', [keeper(1)], true, true],
  ['the only one is of another company', [keeper(1, { otherParty: true })], false, true],
])('can be opened or not when %s', async (_, candidates, more, isOffered) => {
  await begin({ candidates, check: { more, opens: opensWith() } })
  expect(dialog().includes(OPEN)).toBe(isOffered)
})

it('Escape closes the window on top alone, and nothing is asked or lost', async () => {
  const api = await begin(opener(AS_ONE))
  await openForm()
  await escapeFrom(form())
  // What was filled in for them is nothing they have typed: no question.
  expect(form()).toBeNull()
  expect(dialog()).toContain('“K-1” yazan hücreleri bağla')
  expect(api.calledWith(CREATE)).toEqual([])
  expect(api.calledWith(CHECK)).toHaveLength(1)
  await openForm()
  type(numberBox(), 'K-1A')
  await escapeFrom(form())
  expect(form()?.querySelector('dialog')).not.toBeNull()
})

it('a record opened for another company is warned of, and not chosen (decision 225)', async () => {
  const theirs = { party: SOUTH, otherParty: true }
  await begin(opener(({ id }) => [keeper(1, { id, ...theirs })]))
  await openForm()
  await click(inForm('Aç'))
  await settle()
  expect(radios().map(({ checked }) => checked)).toEqual([false])
  expect(document.querySelector('.bind-warning')?.textContent).toContain('Güney firmasının')
})

it('finds the record they have opened with another number', async () => {
  const api = await begin(opener(() => []))
  await openForm()
  type(numberBox(), 'K-7')
  await click(inForm('Aç'))
  await settle()
  const [made] = api.calledWith(CREATE).map(({ body }) => body as Made)
  expect(made?.values).toMatchObject({ keeper_no: 'K-7' })
  expect(api.calledWith(CHECK).at(-1)?.body).toMatchObject({ target: made?.id })
  expect(radios().map(({ checked }) => checked)).toEqual([true])
})

it('says what it always says of a number that is taken, and nothing of whose it is', async () => {
  const world = opener(AS_ONE)
  const taken = fail(409, 'key_taken')
  await begin({ ...world, routes: { ...world.routes, [CREATE]: taken } })
  await openForm()
  await click(inForm('Aç'))
  await settle()
  expect(form()?.querySelector('[role="alert"]')?.textContent).not.toBe('')
  expect(numberBox().value).toBe('K-1')
})

it('looks again when it is not known whether the record was opened', async () => {
  const world = opener(AS_ONE)
  const create = world.routes?.[CREATE]
  await begin({
    ...world,
    routes: {
      ...world.routes,
      [CREATE]: async (body) => {
        await create?.(body)
        throw new TypeError('Failed to fetch')
      },
    },
  })
  await openForm()
  await click(inForm('Aç'))
  await settle()
  expect(form()).not.toBeNull()
  await escapeFrom(form())
  expect(form()).toBeNull()
  expect(radios().map(({ checked }) => checked)).toEqual([true])
})

it('Ctrl+Z goes to the record that was opened last', async () => {
  await begin(opener(AS_ONE))
  await openForm()
  await click(inForm('Aç'))
  await settle()
  await click(button('Listeye dön'))
  await click(button('Tabloya dön'))
  await settle()
  await click(button('Geri al'))
  await settle()
  expect(document.body.textContent).toContain(
    'Son yaptığınız, K-1 numaralı kaydı açmaktı (Bakıcı). Geri alırsanız silinir.',
  )
})

it('asks nobody for a company they cannot choose, and sends theirs', async () => {
  const opens = opensWith({ preset: { path: 'firm', value: NORTH.id, locked: true } })
  const api = await begin(opener(AS_ONE, { opens }))
  await openForm()
  expect(form()?.querySelector('.form-fixed')?.textContent).toBe('Firma Kuzey')
  await click(inForm('Aç'))
  await settle()
  expect(api.calledWith(CREATE)).toMatchObject([
    { body: { values: { keeper_no: 'K-1', firm: NORTH.id } } },
  ])
})
