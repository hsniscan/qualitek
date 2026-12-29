import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { navigate } from '../routing/routing.ts'
import { named } from '../test/fixtures.ts'
import { click, fail, networkDown, ok, setupDom, type Handler } from '../test/harness.tsx'
import { installDialogDouble } from '../test/dialog-double.ts'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  box,
  card,
  inTable,
  later,
  opened,
  openCard,
  other,
  press,
  updateOf,
  value,
  writable,
  type Fields,
  type Json,
} from './test-card-writes.ts'
import {
  cardOf,
  HALL,
  historyOf,
  liftId,
  liftServer,
  recordOf,
  ROWS,
  under,
  VIEW,
  type LiftServer,
} from './test-lifts.ts'

// What the card says of a value that was written on it, and the ways that lead back to it (decision 0032, "Parça Y": Y5,
// Y7, Y8, Y9), in the whole site.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
installDialogDouble()
layOutGrids()
let server: LiftServer
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
})

const LIFT = liftId(0)
const UPDATE = updateOf('lift', LIFT)
const OPTIONS = `POST ${under}/records/lift/options`
const said = (data: object): Response => ok({ ...data, stamp: server.stamp })(undefined) as Response
/** The server does not take the value: they have to write another one. */
const REFUSED = fail(400, 'party_not_allowed')
const why = (): string => card().querySelector('.record-why')?.textContent ?? ''
const button = (label: string, within: ParentNode = card()): HTMLButtonElement => {
  const all = [...within.querySelectorAll<HTMLButtonElement>('button')]
  const found = all.find((one) => (one.getAttribute('aria-label') ?? one.textContent) === label)
  if (found === undefined)
    throw new Error(`no ${label} among ${all.map((b) => b.textContent).join('; ')}`)
  return found
}
const write = async (path: string, text: string): Promise<void> => {
  await opened(path)
  typeInto(text)
  await press('Enter')
}
const listed = async (): Promise<HTMLElement> => {
  await click(document.querySelector('.grid-status .write-problems') as HTMLElement)
  return document.querySelector('.problem-list') as HTMLElement
}

/** With fields of every kind that is written on a card; what is written is what the record says next. */
const RICH = {
  note: 'not 0',
  hall: null,
  crew: null,
  owner: null,
  legs: { a: { why: 'x' }, b: { why: 'y' } },
}
function rich(start: Json = {}): {
  readonly sent: Json[]
  readonly routes: Record<string, Handler>
} {
  const sent: Json[] = []
  let values: Json = { ...RICH, ...start }
  let version = 1
  const record = (): Json => ({
    ...{ id: LIFT, version, key: 'A0', closed: [], values },
    can: {
      delete: true,
      assign: true,
      writable: ['note', 'hall', 'crew', 'owner', 'legs.why', 'bound'],
    },
  })
  const field = (path: string, type: string, more: Json): Json => ({
    ...{ path, label: named(path), type },
    write: { field: path, required: false, ...more },
  })
  const facts = [
    field('note', 'text', {}),
    field('hall', 'link', { link: true }),
    field('crew', 'link', { link: true, many: true }),
    field('owner', 'party', { shares: true }),
    field('bound', 'link', { link: true, many: true, through: true }),
  ]
  const legs = {
    ...{ kind: 'group', id: 'legs', label: named('Ayaklar'), group: 'legs' },
    columns: [field('why', 'text', { field: 'legs.why' })],
    rows: ['a', 'b'].map((item) => ({ item, label: named(item) })),
  }
  const names: Record<string, string> = { h1: 'H1', h2: 'H2', main: 'Ana firma' }
  const linkTo = (id: string): Json => ({ link: `l-${id}`, id, key: names[id], label: names[id] })
  return {
    sent,
    routes: {
      [cardOf('lift')]: other(server, cardOf('lift'), (data) => {
        const { tabs } = data as unknown as Fields
        const [general, ...others] = tabs
        const boxes = [{ ...general?.boxes[0], fields: facts }, legs]
        return { ...data, tabs: [{ ...general, boxes }, ...others] }
      }),
      [recordOf('lift', LIFT)]: () => said({ ...record(), unmet: [] }),
      [OPTIONS]: (body) => {
        const { resolve, ids } = body as { resolve?: { text: string }[]; ids?: string[] }
        if (resolve !== undefined)
          return said({
            resolved: resolve.map(({ text }) => {
              const id = Object.keys(names).find((one) => names[one] === text)
              return id === undefined ? { missing: true } : { id }
            }),
          })
        const found = Object.keys(names).filter((id) => ids?.includes(id) ?? true)
        return said({
          options: found.map((id) => ({
            ...{ id, label: names[id] },
            ...(id === 'main' ? { shares: true } : {}),
          })),
          hasMore: false,
        })
      },
      [UPDATE]: (body) => {
        const { changes } = body as { changes: Json }
        sent.push(changes)
        version += 1
        const next = Object.entries(changes).map(([path, to]) => {
          if (path === 'legs') return [path, { ...(values['legs'] as Json), ...(to as Json) }]
          if (path === 'hall')
            return [path, { items: [linkTo((to as { id: string }).id)], hasHidden: false }]
          if (path === 'crew')
            return [
              path,
              {
                items: (to as { add: { id: string }[] }).add.map(({ id }) => linkTo(id)),
                hasHidden: false,
              },
            ]
          if (path === 'owner') return [path, { id: to, name: names[to as string] }]
          return [path, to]
        })
        values = { ...values, ...(Object.fromEntries(next) as Json) }
        return said({ operationId: `op-r${String(version)}`, warnings: [], record: record() })
      },
    },
  }
}

describe('how it is going, beside the value', () => {
  it('says for two seconds that it was saved, and of what was undone nothing', async () => {
    await openCard(server, {
      [`POST ${under}/operations/op-w0/revert`]: () => {
        Object.assign(server.lifts[0] ?? {}, { note: 'not 0', version: 3 })
        const record = { id: LIFT, version: 3, key: 'A0', closed: [], values: { note: 'not 0' } }
        return said({ operationId: 'op-u', reverted: 1, skipped: [], record })
      },
    })
    await write('note', 'yeni')
    const signs = (): number => card().querySelectorAll('.record-sign').length
    expect(card().querySelector('.record-sign')?.textContent).toBe('Kaydedildi')
    const status = [...card().querySelectorAll('[role="status"]')].map((one) => one.textContent)
    expect(status).toContain('Not: kaydedildi')
    await act(() => new Promise((resolve) => setTimeout(resolve, 2100)))
    expect(signs()).toBe(0)
    await press('z', { ctrlKey: true })
    expect(value('note')?.textContent).toContain('not 0')
    expect(signs()).toBe(0)
  })

  it('says nothing of what was written in the table', async () => {
    await openCard(server)
    const cell = document.querySelector<HTMLElement>('.grid-body [data-row="0"] [data-column="1"]')
    await click(cell as HTMLElement)
    await press('Enter')
    typeInto('tablodan')
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('tablodan')
    expect(card().querySelector('.record-sign')).toBeNull()
  })

  it('waits while there is no connection', async () => {
    await openCard(server, { [UPDATE]: networkDown })
    await write('note', 'yeni')
    expect(card().querySelector('.record-sign')?.textContent).toBe('Bekliyor')
    expect(value('note')?.textContent).toContain('yeni')
  })
})

describe('what was not saved', () => {
  it('stands there in place of the value, with why and the buttons of the table', async () => {
    const api = await openCard(server, { [UPDATE]: REFUSED })
    await write('note', 'yeni')
    expect(card().querySelector('.record-refused')?.textContent).toBe('yeni')
    expect(why()).toContain('Eski değer duruyor: not 0. “Vazgeç” ona döner.')
    expect(asked(api, UPDATE)).toBe(1)
    expect(() => button('Metni kopyala')).toThrow()
    await click(button('Vazgeç'))
    expect(card().querySelector('.record-why')).toBeNull()
    expect(document.activeElement).toBe(value('note'))
    expect(value('note')?.textContent).toContain('not 0')
  })

  it('stays with its field when its condition does not hold any more (Y7)', async () => {
    const route = recordOf('lift', LIFT)
    let unmet: string[] = []
    const good = writable(server)[route]
    await openCard(server, {
      [route]: async (body) => {
        const { data } = (await ((await good?.(body)) as Response).json()) as { data: Json }
        return said({ ...data, unmet })
      },
      [UPDATE]: (body) => {
        const { changes } = body as { changes: Json }
        if ('secret' in changes) return fail(403, 'forbidden')(body)
        return server.routes[UPDATE]?.(body) as Response
      },
    })
    await write('secret', 'yarım')
    unmet = ['secret']
    await write('note', 'yeni')
    expect(card().querySelector('.record-refused')?.textContent).toBe('yarım')
    await click(button('Vazgeç'))
    expect(card().textContent).not.toContain('gizli 0')
  })

  it('asks on the card when somebody else has changed it, and never writes over it unasked (Y5)', async () => {
    let isFirst = true
    const now = {
      ...{ id: LIFT, version: 2, key: 'A0', closed: [], values: { note: 'onun', lift_no: 'A0' } },
      can: { delete: true, assign: true, writable: ['note', 'secret'] },
    }
    const api = await openCard(server, {
      [UPDATE]: (body) => {
        if (!isFirst) return server.routes[UPDATE]?.(body) as Response
        isFirst = false
        Object.assign(server.lifts[0] ?? {}, { note: 'onun', version: 2 })
        return fail(409, 'version_conflict', { record: now })(body)
      },
    })
    await write('note', 'benim')
    expect(asked(api, UPDATE)).toBe(1)
    expect(server.lifts[0]?.note).toBe('onun')
    expect(why()).toContain('bir başkası burayı onun yaptı')
    expect(why()).not.toContain('tablonun altında')
    expect(button('onun kalsın')).toBeDefined()
    await click(button('benim yazılsın'))
    await later()
    expect(server.lifts[0]?.note).toBe('benim')
    expect(card().querySelector('.record-why')).toBeNull()
  })

  it('says why several cells are not taken into the box', async () => {
    await openCard(server)
    await opened('note')
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.assign(event, { clipboardData: { getData: () => 'a\tb' } })
    act(() => {
      box().dispatchEvent(event)
    })
    expect(why()).toContain('tek hücre yapıştırılabilir')
    await press('Escape')
    expect(card().querySelector('.record-why')).toBeNull()
  })

  it('says why Ctrl+Y does nothing while a box is open', async () => {
    await openCard(server)
    await opened('note')
    typeInto('yarım')
    act(() => {
      card()
        .querySelector('.record-act')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }))
    })
    expect(box().value).toBe('yarım')
    expect(card().querySelector('.record-why [role="alert"]')).not.toBeNull()
  })
})

describe('values of every kind', () => {
  it('a name is looked up as in the table; one nobody knows is said there', async () => {
    const { sent, routes } = rich()
    await openCard(server, routes)
    await write('hall', 'H2')
    expect(sent).toEqual([{ hall: { id: 'h2' } }])
    expect(value('hall')?.closest('dd')?.textContent).toContain('H2')
    await write('hall', 'H9')
    expect(sent).toHaveLength(1)
    expect(card().querySelector('.record-refused')?.textContent).toBe('H9')
    expect(button('Vazgeç')).toBeDefined()
  })

  it('can be asked for once more where that may help', async () => {
    const { sent, routes } = rich()
    let isClosed = true
    await openCard(server, {
      ...routes,
      [OPTIONS]: (body) =>
        (isClosed && 'resolve' in (body as Json) ? fail(403, 'forbidden') : routes[OPTIONS])?.(
          body,
        ) as Response,
    })
    await write('hall', 'H2')
    expect(card().querySelector('.record-refused')?.textContent).toBe('H2')
    isClosed = false
    await click(button('Yeniden dene'))
    await later()
    expect(sent).toEqual([{ hall: { id: 'h2' } }])
  })

  it('several names, and the cell of a group of its own row', async () => {
    const { sent, routes } = rich()
    await openCard(server, routes)
    await write('crew', 'H1; H2')
    await write('b.why', 'eğik')
    expect(sent).toEqual([
      { crew: { add: [{ id: 'h1' }, { id: 'h2' }], remove: [] } },
      { legs: { b: { why: 'eğik' } } },
    ])
    expect(value('a.why')?.textContent).toContain('x')
    expect(value('b.why')?.textContent).toContain('eğik')
  })

  it('an owner with which all others see the record is asked about first (Y8)', async () => {
    const { sent, routes } = rich()
    await openCard(server, routes)
    expect(value('owner')?.textContent).toContain('boş')
    await write('owner', 'Ana firma')
    expect(sent).toEqual([])
    expect(card().querySelector('.record-refused')?.textContent).toBe('Ana firma')
    await click(button('Bütün taraflar görsün'))
    await later()
    expect(sent).toEqual([{ owner: 'main' }])
  })

  it('opens a list for more than twenty links, and says of links with fields of their own why they are not changed', async () => {
    const items = Array.from({ length: 21 }, (_, n) => ({
      link: `l${String(n)}`,
      id: `r${String(n)}`,
      key: `R${String(n)}`,
      label: `R${String(n)}`,
    }))
    await openCard(server, rich({ crew: { items, hasHidden: false } }).routes)
    await click(button('crew: 21 kayıt, değiştir'))
    expect(card().querySelectorAll('.link-own [role="option"]')).toHaveLength(21)
    await press('Escape')
    await click(button('bound: boş, değiştir'))
    expect(card().textContent).toContain('ek bilgi de duruyor')
    expect(card().querySelector('.record-edit')).toBeNull()
  })
})

const HALL_UPDATE = updateOf('hall', HALL)
/** The hall is written on its card, whose field is no column of the table. */
const hallRoutes = (): Record<string, Handler> => {
  const can = { delete: true, assign: true, writable: ['size'] }
  const history = {
    operations: [
      {
        ...{ operationId: 'op-h', kind: 'edit', at: '2026-12-25T11:32:00.000Z' },
        actor: { id: 'someone', name: 'Ada Örnek' },
        changes: [{ path: 'size', old: '30 m²', new: '40 m²', byEngine: false }],
      },
    ],
    fields: [{ path: 'size', name: named('Boyut'), type: 'text' }],
    ...{ lists: {}, next: null },
  }
  return {
    [cardOf('hall')]: other(server, cardOf('hall'), (data) => {
      const [size = {}] = (data as unknown as Fields).tabs[0]?.boxes[0]?.fields ?? []
      size['write'] = { field: 'size', required: false }
      return data
    }),
    [recordOf('hall', HALL)]: other(server, recordOf('hall', HALL), (data) => ({ ...data, can })),
    [`${recordOf('hall', HALL)}/history`]: () => said(history),
  }
}
const toHall = async (): Promise<void> => {
  await click(card().querySelector('a.record-link') as HTMLElement)
  await later()
}

describe('the list of what was not saved', () => {
  it('names the record and the field, and leads to the value on the card of that record', async () => {
    await openCard(server, { ...hallRoutes(), [HALL_UPDATE]: REFUSED })
    await toHall()
    await write('size', '50 m²')
    await click(button('Kartı kapat'))
    await later()
    expect(document.querySelector('.record-card')).toBeNull()
    const list = await listed()
    expect(list.textContent).toContain('H1')
    expect(list.textContent).toContain('Boyut')
    expect(() => button('Hücreye git', list)).toThrow()
    await click(button('Kartta göster', list))
    await later()
    await later()
    expect(window.location.pathname).toContain(`/r/hall/${HALL}`)
    expect(document.activeElement).toBe(value('size'))
    expect(card().querySelector('.record-refused')?.textContent).toBe('50 m²')
  })

  it('opens the tab of the value', async () => {
    await openCard(server, { [UPDATE]: REFUSED })
    await write('secret', 'yarım')
    await click([...card().querySelectorAll<HTMLElement>('[role="tab"]')].at(-1) as HTMLElement)
    await click(button('Kartta göster', await listed()))
    await later()
    expect(document.activeElement).toBe(value('secret'))
  })

  it('leaves the lines of the table as they are', async () => {
    await openCard(server, { [UPDATE]: fail(403, 'forbidden') })
    const cell = document.querySelector<HTMLElement>('.grid-body [data-row="0"] [data-column="1"]')
    await click(cell as HTMLElement)
    await press('Enter')
    typeInto('tablodan')
    await press('Enter')
    expect(() => button('Kartta göster', document)).toThrow()
  })

  it('has the text of a box that was open when the rights changed', async () => {
    await openCard(server)
    await opened('secret')
    typeInto('yarım kalan')
    server.stamp = 'second'
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await later()
    await later()
    await later()
    expect(server.lifts[0]?.secret).toBe('gizli 0')
    const list = await listed()
    expect(list.textContent).toContain('yarım kalan')
  })
})

describe('writing the old value (Y9)', () => {
  const pressOld = async (name: string): Promise<void> => {
    await click([...card().querySelectorAll<HTMLElement>('[role="tab"]')].at(-1) as HTMLElement)
    await later()
    await click(button(`Eski değeri yaz: ${name}`))
    await later()
    await later()
  }

  it('of a linked record is written by its card, which leads to it', async () => {
    const sent: unknown[] = []
    const api = await openCard(server, {
      ...hallRoutes(),
      [HALL_UPDATE]: (body) => {
        sent.push((body as { changes: unknown }).changes)
        const record = { id: HALL, version: 2, key: 'H1', closed: [], values: { size: '30 m²' } }
        return said({ operationId: 'op-h2', warnings: [], record })
      },
    })
    await toHall()
    await pressOld('Boyut, 30 m²')
    expect(sent).toEqual([{ size: '30 m²' }])
    expect(asked(api, UPDATE)).toBe(0)
    expect(document.activeElement).toBe(value('size'))
  })

  it('of a record that no filter lets in, and of a field the table has no column for', async () => {
    const secret = other(server, historyOf(LIFT), (data) => ({
      ...data,
      operations: (data['operations'] as Json[]).map((one) => ({
        ...one,
        changes: [{ path: 'secret', old: 'eskisi', new: 'gizli 0', byEngine: false }],
      })),
      fields: [{ path: 'secret', name: named('Sır'), type: 'text' }],
    }))
    await openCard(server, {
      [historyOf(LIFT)]: secret,
      [ROWS]: other(server, ROWS, (data) => ({ ...data, rows: (data['rows'] as Json[]).slice(1) })),
    })
    expect(inTable(0)).toContain('not 1')
    await pressOld('Sır, eskisi')
    expect(server.lifts[0]?.secret).toBe('eskisi')
  })
})

describe('over the whole screen', () => {
  beforeEach(() => {
    onScreen(700)
  })

  it('says what was undone, and has the button for it', async () => {
    await openCard(server, {
      [`POST ${under}/operations/op-w0/revert`]: () => {
        Object.assign(server.lifts[0] ?? {}, { note: 'not 0', version: 3 })
        const values = { note: 'not 0', lift_no: 'A0' }
        const record = { id: LIFT, version: 3, key: 'A0', closed: [], values }
        return said({ operationId: 'op-u', reverted: 1, skipped: [], record })
      },
    })
    expect(card().tagName).toBe('DIALOG')
    await write('note', 'yeni')
    const foot = (): string => card().querySelector('.record-foot')?.textContent ?? ''
    expect(foot()).toContain('Kaydedildi')
    await click(button('Geri al, Ctrl+Z'))
    await later()
    expect(foot()).toContain('Geri alındı')
    expect(value('note')?.textContent).toContain('not 0')
  })

  it('asks over the card before a press on it deletes the record, once', async () => {
    onScreen(WIDE)
    await openCard(server)
    const cell = document.querySelector<HTMLElement>('.grid-body [data-row="0"] [data-column="1"]')
    await click(cell as HTMLElement)
    await click(button('Satır işlemleri', document))
    await click(button('Sil', document))
    // Such a button takes no press at first.
    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)))
    await click(button('Kaydı sil', document))
    await later()
    await click(button('Geri al, Ctrl+Z', document))
    await later()
    // It is heard of with whatever is drawn next.
    onScreen(700)
    await click(card().querySelectorAll<HTMLElement>('[role="tab"]')[1] as HTMLElement)
    await later()
    expect(card().tagName).toBe('DIALOG')
    await click(button('Yinele, Ctrl+Y', card()))
    await later()
    const open = [...document.querySelectorAll('dialog[open]:not(.record-card)')]
    expect(open).toHaveLength(1)
    expect(open[0]?.textContent).toContain('silinsin mi')
    expect(server.gone.has(0)).toBe(false)
  })
})

describe('before a table nobody writes in', () => {
  const readOnly = (): Handler =>
    other(server, VIEW, (data) => ({
      ...{ ...data, edit: 'none', bin: undefined },
      columns: (data['columns'] as Json[]).map((one) => ({ ...one, write: undefined })),
    }))

  it('asks before the person leaves with a text that was not saved', async () => {
    await openCard(server, { [VIEW]: readOnly(), [UPDATE]: REFUSED })
    await write('note', 'yeni')
    expect(document.querySelector('.grid-status .write-problems')?.textContent).toContain('1 hücre')
    act(() => {
      navigate('/')
    })
    expect(document.querySelector('dialog[open]')?.textContent).toContain('1 hücre kaydedilmedi')
  })
})
