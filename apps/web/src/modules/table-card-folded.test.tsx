import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { named } from '../test/fixtures.ts'
import { click, fail, ok, setupDom, type Handler } from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  box,
  card,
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
import { cardOf, liftId, liftServer, recordOf, type LiftServer } from './test-lifts.ts'

// What waits for the person in a box of the card they have folded (decision 0032, "Parça K": D14), in the whole site.

vi.setConfig({ testTimeout: 30_000 })
setupDom()
layOutGrids()
let server: LiftServer
beforeEach(() => {
  window.localStorage.clear()
  onScreen(WIDE)
  server = liftServer()
})

const LIFT = liftId(0)
const UPDATE = updateOf('lift', LIFT)
const REFUSED = fail(400, 'party_not_allowed')
const button = (label: string, within: ParentNode = card()): HTMLButtonElement => {
  const all = [...within.querySelectorAll<HTMLButtonElement>('button')]
  const found = all.find((one) => (one.getAttribute('aria-label') ?? one.textContent) === label)
  if (found === undefined) throw new Error(`no button ${label}`)
  return found
}
const REST = 'Öteki bilgiler'
const LEGS = 'Ayaklar'
/** As it stands under its name; '': only the name does. */
const under = (name: string): string =>
  (button(name).closest('.record-box')?.textContent ?? '').slice(name.length)
const fold = (name: string): Promise<void> => click(button(name))
const write = async (path: string, text: string): Promise<void> => {
  await opened(path)
  typeInto(text)
  await press('Enter')
}
/** With a table beside the facts, whose cells are written too. */
const openLift = (routes: Readonly<Record<string, Handler>> = {}): ReturnType<typeof openCard> => {
  const own = { ...server.routes, ...writable(server) }
  const from: LiftServer = { ...server, routes: own }
  const column = (path: string): Json => ({
    ...{ path, label: named(path), type: 'text' },
    write: { field: `legs.${path}`, required: false },
  })
  const legs = {
    ...{ kind: 'group', id: 'group:legs', label: named(LEGS), group: 'legs' },
    columns: [column('why'), column('who')],
    rows: ['a', 'b'].map((item) => ({ item, label: named(`ayak ${item}`) })),
  }
  return openCard(server, {
    [cardOf('lift')]: other(from, cardOf('lift'), (data) => {
      const [general, ...others] = (data as unknown as Fields).tabs
      return {
        ...data,
        tabs: [{ ...general, boxes: [...(general?.boxes ?? []), legs] }, ...others],
      }
    }),
    [recordOf('lift', LIFT)]: other(from, recordOf('lift', LIFT), (data) => ({
      ...data,
      values: {
        ...(data['values'] as Json),
        legs: { a: { why: 'x', who: 'p' }, b: { why: 'y', who: 'q' } },
      },
      can: { delete: true, assign: true, writable: ['note', 'secret', 'legs.why', 'legs.who'] },
    })),
    ...routes,
  })
}

describe('a value in a box that is folded (D14)', () => {
  it('is gone past with Tab', async () => {
    await openLift()
    await fold(REST)
    expect(under(REST)).toBe('')
    expect(value('note')).toBeNull()
    await opened('a.why')
    await press('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(value('a.why'))
    await fold(LEGS)
    await fold(REST)
    await opened('note')
    await press('Tab')
    await press('Tab')
    // The last one there is: nothing of the table that is folded.
    expect(document.activeElement).toBe(value('secret'))
  })

  it('stays with its text while its box is open, and is written', async () => {
    await openLift()
    await opened('note')
    typeInto('yarım')
    const before = box()
    await fold(REST)
    expect(box()).toBe(before)
    expect(box().value).toBe('yarım')
    expect(under(REST)).toContain('Not')
    expect(under(REST)).not.toContain('Sır')
    box().focus()
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('yarım')
    // It waits for nobody any more, and the focus is not lost with it.
    expect(under(REST)).toBe('')
    expect(card().contains(document.activeElement)).toBe(true)
  })

  it('is there while it is on its way', async () => {
    let answer = (): void => undefined
    const wait = new Promise<void>((resolve) => {
      answer = resolve
    })
    await openLift({
      [UPDATE]: async (body) => {
        await wait
        return (await server.routes[UPDATE]?.(body)) as Response
      },
    })
    await write('note', 'yolda')
    await fold(REST)
    expect(under(REST)).toContain('yolda')
    answer()
    await later()
    expect(under(REST)).toBe('')
  })

  it('that was refused is told and answered there, and the rest stays folded', async () => {
    const api = await openLift({ [UPDATE]: REFUSED })
    await write('note', 'yeni')
    await write('b.why', 'neden')
    await fold(REST)
    await fold(LEGS)
    expect(under(REST)).toContain('yeni')
    expect(under(REST)).toContain('Eski değer duruyor: not 0.')
    expect(under(REST)).not.toContain('gizli 0')
    expect(under(LEGS)).toContain('ayak b')
    expect(under(LEGS)).toContain('neden')
    expect(under(LEGS)).not.toMatch(/ayak a|who/)
    const [note, why] = [...card().querySelectorAll<HTMLElement>('.record-why')]
    if (note === undefined || why === undefined) throw new Error('one of them is not told')
    await click(button('Vazgeç', note))
    expect(under(REST)).toBe('')
    expect(card().contains(document.activeElement)).toBe(true)
    await click(button('Vazgeç', why))
    expect(under(LEGS)).toBe('')
    expect(asked(api, UPDATE)).toBe(2)
  })
})

describe('what leads to a value opens its box', () => {
  it('"Kartta göster"', async () => {
    await openLift({ [UPDATE]: REFUSED })
    await write('secret', 'yarım')
    await fold(REST)
    await click(document.querySelector('.grid-status .write-problems') as HTMLElement)
    await click(button('Kartta göster', document.querySelector('.problem-list') as HTMLElement))
    await later()
    expect(document.activeElement).toBe(value('secret'))
    expect(value('note')).not.toBeNull()
  })

  it('"Eski değeri yaz", in the tab it stands in', async () => {
    await openLift({
      [`${recordOf('lift', LIFT)}/history`]: () =>
        ok({
          operations: [
            {
              ...{ operationId: 'op-h', kind: 'edit', at: '2026-12-25T11:32:00.000Z' },
              actor: { id: 'someone', name: 'Ada Örnek' },
              changes: [{ path: 'secret', old: 'eskisi', new: 'gizli 0', byEngine: false }],
            },
          ],
          fields: [{ path: 'secret', name: named('Sır'), type: 'text' }],
          ...{ lists: {}, next: null, stamp: server.stamp },
        })(undefined),
    })
    await fold(REST)
    await click([...card().querySelectorAll<HTMLElement>('[role="tab"]')].at(-1) as HTMLElement)
    await later()
    await click(button('Eski değeri yaz: Sır, eskisi'))
    await later()
    await later()
    expect(document.activeElement).toBe(value('secret'))
    expect(value('note')).not.toBeNull()
  })
})
