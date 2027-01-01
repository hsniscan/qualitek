import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { layOutGrids } from '../grid/test-support.tsx'
import { typeInto } from '../grid/write/test-table.tsx'
import { click, fail, goBack, ok, setupDom, type Handler } from '../test/harness.tsx'
import { onScreen, WIDE } from '../test/screen.ts'
import {
  asked,
  box,
  card,
  dataOf,
  inTable,
  later,
  opened,
  openCard,
  other,
  press,
  step,
  updateOf,
  value,
  writable,
  type Json,
} from './test-card-writes.ts'
import {
  HALL,
  liftId,
  liftServer,
  recordOf,
  ROWS,
  under,
  VIEW,
  type LiftServer,
} from './test-lifts.ts'

// Changing values in the card beside a table, in the whole site (decision 0032, "Parça Y": Y1, Y2, Y4, Y6, Y7).

vi.setConfig({ testTimeout: 30_000 })
const getContainer = setupDom()
layOutGrids()
let server: LiftServer
beforeEach(() => {
  onScreen(WIDE)
  server = liftServer()
})

describe('a value of the card is pressed and written', () => {
  it('is a button that says its field, its value and that it can be changed', async () => {
    await openCard(server)
    expect(value('note')?.getAttribute('aria-label')).toBe('Not: not 0, değiştir')
    expect(value('hall')).toBeNull()
    expect(card().textContent).toContain('Değiştirmek için değere basın')
  })

  it('is none where the record does not take it (Y1)', async () => {
    await openCard(server, {
      [recordOf('lift', liftId(0))]: other(server, recordOf('lift', liftId(0)), (data) => ({
        ...data,
        can: { delete: true, assign: true, writable: ['secret'] },
      })),
    })
    expect(value('note')).toBeNull()
    expect(value('secret')).not.toBeNull()
  })

  it('writes with Enter, keeps the focus on the value and shows it in the table at once (Y2)', async () => {
    const api = await openCard(server)
    await opened('note')
    expect(box().value).toBe('not 0')
    const lists = asked(api, ROWS)
    const reads = asked(api, recordOf('lift', liftId(0)))
    typeInto('yeni')
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('yeni')
    expect(asked(api, updateOf('lift', liftId(0)))).toBe(1)
    expect(document.activeElement).toBe(value('note'))
    expect(inTable(0)).toContain('yeni')
    expect(value('note')?.textContent).toContain('yeni')
    // The rows are read again once, where they stand; the card is too.
    expect(asked(api, ROWS)).toBe(lists + 1)
    expect(asked(api, recordOf('lift', liftId(0)))).toBe(reads + 1)
  })

  it('takes what an upload has left there from both at once, before either is read again', async () => {
    const path = recordOf('lift', liftId(0))
    const doubts = ['secret', 'note'].map((one) => ({ path: one, rule: '$ahead' }))
    const marks = { texts: { note: 'iskele yok' }, doubts }
    const isLeft = (): boolean => server.lifts[0]?.version === 1
    let isHeld = false
    Object.assign(server.lifts[0] ?? {}, { note: null })
    await openCard(server, {
      [path]: (body) => {
        if (isHeld) return new Promise<Response>(() => undefined)
        return other(server, path, (data) => ({
          ...{ ...data, can: { delete: true, assign: true, writable: ['note', 'secret'] } },
          ...(isLeft() ? marks : {}),
        }))(body)
      },
      [ROWS]: (body) => {
        if (isHeld) return new Promise<Response>(() => undefined)
        return other(server, ROWS, (data) => ({
          ...data,
          rows: (data['rows'] as Json[]).map((row, n) =>
            n === 0 && isLeft() ? { ...row, texts: marks.texts } : row,
          ),
        }))(body)
      },
    })
    const isRed = (): readonly boolean[] => [
      document.querySelector('.grid-body [data-row="0"] .is-misfit') !== null,
      card().querySelector('.mark.is-misfit') !== null,
    ]
    expect(isRed()).toEqual([true, true])
    const doubted = (): number => card().querySelectorAll('.mark.is-doubt').length
    expect(doubted()).toBe(1)
    isHeld = true
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('yeni')
    expect(isRed()).toEqual([false, false])
    // The answer to what was written has no doubts any more, and the card was not read again.
    expect(doubted()).toBe(0)
    expect(inTable(0)).toContain('yeni')
  })

  it('never shows the old value in the table while the list is on its way (Y2)', async () => {
    let isHeld = false
    let open = (): void => undefined
    const wait = new Promise<void>((resolve) => {
      open = resolve
    })
    await openCard(server, {
      [ROWS]: async (body) => {
        const answer = (await server.routes[ROWS]?.(body)) as Response
        if (isHeld) await wait
        return answer
      },
    })
    isHeld = true
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(inTable(0)).toContain('yeni')
    open()
    await later()
    expect(inTable(0)).toContain('yeni')
  })

  it('tells the table what somebody else has written over it since, once the card has read it', async () => {
    await openCard(server)
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    Object.assign(server.lifts[0] ?? {}, { note: 'başkasının', version: 3 })
    const [, down] = card().querySelectorAll<HTMLElement>('.record-act')
    await click(down as HTMLElement)
    await later()
    expect(inTable(0)).toContain('yeni')
    await click(card().querySelector('.record-act') as HTMLElement)
    await later()
    expect(value('note')?.textContent).toContain('başkasının')
    expect(inTable(0)).toContain('başkasının')
  })

  it('goes on with Tab, stays at the last one, and Escape leaves the card open', async () => {
    const api = await openCard(server)
    await opened('note')
    typeInto('ilk')
    await press('Tab')
    expect(server.lifts[0]?.note).toBe('ilk')
    expect(box().value).toBe('gizli 0')
    typeInto('yarım')
    await press('Escape')
    expect(document.activeElement).toBe(value('secret'))
    expect(asked(api, updateOf('lift', liftId(0)))).toBe(1)
    await opened('secret')
    await press('Tab')
    expect(document.activeElement).toBe(value('secret'))
    await opened('secret')
    await press('Tab', { shiftKey: true })
    expect(box().value).toBe('ilk')
  })

  it('begins with what stands there marked, so that typing writes over it (164)', async () => {
    await openCard(server)
    await opened('note')
    expect([box().selectionStart, box().selectionEnd]).toEqual([0, 'not 0'.length])
    await press('Tab')
    expect([box().selectionStart, box().selectionEnd]).toEqual([0, 'gizli 0'.length])
    // The arrows stay in the box: whoever wants only a letter of it goes there.
    await press('ArrowLeft')
    expect(box().value).toBe('gizli 0')
    await press('Escape')
  })

  it('writes when something else is pressed', async () => {
    await openCard(server)
    await opened('note')
    typeInto('yeni')
    act(() => {
      box().blur()
    })
    await later()
    expect(server.lifts[0]?.note).toBe('yeni')
  })

  it('is undone with the focus in the card', async () => {
    const undone = `POST ${under}/operations/op-w0/revert`
    const api = await openCard(server, {
      [undone]: () => {
        Object.assign(server.lifts[0] ?? {}, { note: 'not 0', version: 3 })
        return dataOf(server.routes[updateOf('lift', liftId(0))], { changes: {} }).then((data) =>
          ok({ ...data, operationId: 'op-u', reverted: 1, skipped: [] })(undefined),
        )
      },
    })
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    const lists = asked(api, ROWS)
    await press('z', { ctrlKey: true })
    expect(asked(api, undone)).toBe(1)
    expect(value('note')?.textContent).toContain('not 0')
    expect(asked(api, ROWS)).toBe(lists + 1)
  })
})

describe('a box belongs to the record it was opened on (Y4, Y6)', () => {
  it('is written there when the card goes on to another record', async () => {
    const api = await openCard(server, {}, 1)
    // Another row, and back with the browser while the box is open.
    await click(card().querySelector('a.record-link') as HTMLElement)
    await later()
    expect(card().querySelector('h2')?.textContent).toBe('H1')
    await step(goBack)
    await opened('note')
    typeInto('birinin')
    await step(async () => {
      await act(async () => {
        window.history.forward()
        await Promise.resolve()
      })
    })
    expect(card().querySelector('h2')?.textContent).toBe('H1')
    expect(server.lifts[1]?.note).toBe('birinin')
    expect(asked(api, updateOf('hall', HALL))).toBe(0)
  })

  it('is written when the card goes on to the next row, not into that one', async () => {
    await openCard(server)
    await opened('note')
    typeInto('sıfırın')
    // By the program: the box is told nothing.
    await click(card().querySelectorAll<HTMLElement>('.record-act')[1] as HTMLElement)
    await later()
    expect(server.lifts[0]?.note).toBe('sıfırın')
    expect(server.lifts[1]?.note).toBe('not 1')
  })

  it.each([
    [
      'another tab is opened',
      () => [...card().querySelectorAll<HTMLElement>('[role="tab"]')].at(-1),
    ],
    ['the card is closed', () => card().querySelector<HTMLElement>('[aria-label="Kartı kapat"]')],
  ])('is written when %s', async (_name, button) => {
    await openCard(server)
    await opened('note')
    typeInto('kalan')
    await click(button() as HTMLElement)
    await later()
    expect(server.lifts[0]?.note).toBe('kalan')
  })

  it('stays with its text while the record is read again, also when that fails', async () => {
    let isFailing = false
    const route = recordOf('lift', liftId(0))
    const good = writable(server)[route]
    await openCard(server, {
      [route]: (body) => (isFailing ? fail(500, 'internal_error')(body) : good?.(body)) as Response,
    })
    isFailing = true
    await opened('note')
    typeInto('yeni')
    await press('Tab')
    typeInto('yarım')
    await later()
    expect(card().textContent).toContain('Yenilenemedi')
    expect(box().value).toBe('yarım')
    expect(value('note')?.textContent).toContain('yeni')
    isFailing = false
    await click(card().querySelector('.record-stale button') as HTMLElement)
    await later()
    expect(card().textContent).not.toContain('Yenilenemedi')
    expect(box().value).toBe('yarım')
    act(() => {
      box().blur()
    })
    await later()
    expect(server.lifts[0]?.secret).toBe('yarım')
  })
})

describe('a value whose condition changes (Y7)', () => {
  it('goes after the write, and never with an open box', async () => {
    let unmet: string[] = []
    const route = recordOf('lift', liftId(0))
    const good = writable(server)[route]
    await openCard(server, {
      [route]: async (body) => ok({ ...(await dataOf(good, body)), unmet })(undefined),
    })
    unmet = ['secret']
    await opened('note')
    typeInto('yeni')
    await press('Tab')
    expect(box().value).toBe('gizli 0')
    await press('Escape')
    expect(value('secret')).toBeNull()
    expect(card().textContent).not.toContain('gizli 0')
  })
})

describe('before a table nobody writes in', () => {
  const readOnly = (): Record<string, Handler> => ({
    [VIEW]: other(server, VIEW, (data) => ({
      ...{ ...data, edit: 'none', bin: undefined },
      columns: (data['columns'] as Json[]).map((one) => ({ ...one, write: undefined })),
    })),
  })

  it('is written with the queue of the table, whose cells stay closed', async () => {
    await openCard(server, readOnly())
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(server.lifts[0]?.note).toBe('yeni')
    expect(inTable(0)).toContain('yeni')
    const cell = getContainer().querySelector<HTMLElement>(
      '.grid-body [data-row="0"] [data-column="1"]',
    )
    await click(cell as HTMLElement)
    await press('Enter')
    expect(getContainer().querySelector('.grid-body [data-editor]')).toBeNull()
  })

  it('says under the table what was not saved', async () => {
    await openCard(server, {
      ...readOnly(),
      [updateOf('lift', liftId(0))]: fail(403, 'forbidden'),
    })
    await opened('note')
    typeInto('yeni')
    await press('Enter')
    expect(getContainer().querySelector('.grid-status')?.textContent).toMatch(/kaydedilmedi/i)
  })
})
