import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { all, cellAt, click, hand, press, setupGrid, text } from '../test-support.tsx'
import { openGroups, type Grouped } from './test-groups.tsx'
import {
  box,
  placeOf,
  settle,
  standsAt,
  typeInto,
  type Woods,
  type WoodsOptions,
} from './test-table.tsx'

// Cells that name a record or a company (decision 0024, section 3), key by key.

setupGrid()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
})

const at = (row: number, name: string): HTMLElement => cellAt(row, placeOf(name))
const changes = ({ sent }: Woods): readonly unknown[] => sent.map((one) => one.changes)
const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}
/** Long enough for the list to be asked for, and for its answer. */
const pause = async (ms = 200): Promise<void> => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
  await settle()
}
const options = (): readonly string[] =>
  [...document.querySelectorAll('.cell-list li')].map(
    (one) => one.querySelector('b')?.textContent ?? '',
  )
const marked = (): readonly Element[] => [...document.querySelectorAll('.cell-list li.is-marked')]
const lines = (): readonly HTMLElement[] => {
  const button = document.querySelector<HTMLElement>('.write-problems')
  if (button?.getAttribute('aria-expanded') === 'false') click(button)
  return all('.problem-line')
}
const pressIn = (line: HTMLElement | undefined, name: string): void => {
  const found = [...(line?.querySelectorAll('button') ?? [])].find(
    (one) => one.textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  click(found)
}

/** Into the third row, and out of the cell again. */
function typeAt(name: string, value: string): void {
  click(at(2, name))
  type(value)
  press('Enter')
  press('Escape')
}

describe('a number that is typed', () => {
  it('is looked up with Enter and never taken from the list, whether it has come or not', async () => {
    const woods = await openGroups()
    click(at(2, '1. bekçi'))
    type('K-01')
    await pause()
    expect(options()).toEqual(['K-014', 'K-015'])
    expect(marked()).toHaveLength(0)
    press('Enter')
    await settle()
    // Without the list too.
    typeInto('K-01')
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.sent).toHaveLength(0)
    expect(lines().map((line) => line.textContent)).toEqual([
      expect.stringContaining('1. bekçi: bu numarada kayıt yok ya da size açık değil.'),
      expect.stringContaining('K-01'),
    ])
  })

  it('is seen in the cell at once, and the person goes on; it is written when it is found', async () => {
    const woods = await openGroups()
    click(at(2, '1. bekçi'))
    type('K-014')
    press('Tab')
    expect(standsAt()).toContain('2. bekçi')
    expect(at(2, '1. bekçi').textContent).toBe('K-014')
    expect(at(2, '1. bekçi').className).toContain('is-saving')
    typeInto('K-015')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      { guards: { set: [{ slot: 0, id: 'g14' }] } },
      { guards: { set: [{ slot: 1, id: 'g15' }] } },
    ])
    expect([at(2, '1. bekçi').textContent, at(2, '2. bekçi').textContent]).toEqual([
      ...['K-014', 'K-015'],
    ])
    expect(document.querySelector('.write-problems')).toBeNull()
  })

  it('that several have is not chosen for the person: the list shows them apart', async () => {
    const woods = await openGroups()
    click(at(2, '1. bekçi'))
    type('K-9')
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.sent).toHaveLength(0)
    pressIn(lines()[0], 'Hücreye git')
    expect(box()?.value).toBe('K-9')
    await pause()
    expect([...document.querySelectorAll('.cell-list li')].map((one) => one.textContent)).toEqual([
      ...['K-9Ad Üç', 'K-9Ad Dört'],
    ])
    press('ArrowDown')
    press('ArrowDown')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([{ guards: { set: [{ slot: 0, id: 'g9b' }] } }])
    // The next time the same one stands first.
    click(at(4, '1. bekçi'))
    type('K-9')
    await pause()
    expect(document.querySelector('.cell-list li')?.textContent).toBe('K-9Ad Dört')
  })

  it('left as it was asks for nothing; emptied with Delete it is written so', async () => {
    const woods = await openGroups()
    click(at(2, 'Bölge'))
    press('F2')
    expect(box()?.value).toBe('B-1')
    press('Enter')
    press('Escape')
    click(at(2, '1. bekçi'))
    press('Delete')
    await settle()
    expect(woods.sent).toHaveLength(0)
    type('K-014')
    press('ArrowRight')
    await settle()
    press('ArrowLeft')
    press('Delete')
    await settle()
    expect(changes(woods).at(-1)).toEqual({ guards: { set: [{ slot: 0, id: null }] } })
    click(at(2, 'Bölge'))
    press('Delete')
    expect(text('.write-hint')).toBe('Bu hücre boş bırakılamaz.')
  })
})

describe('a cell that is emptied while somebody else has written into it', () => {
  const byOther = { link: 'x', id: 'g15', key: 'K-015', label: 'K-015', slot: 0 }
  it.each([
    ['1. bekçi', { guards: { items: [byOther], hasHidden: false } }, 'K-015', 'guards'],
    ['Tabelalar', { signs: { items: [{ ...byOther, label: 'T-9' }] } }, 'T-9', 'signs'],
    ['Sahibi', { owner: { id: 'o3', name: 'Orman C' } }, 'Orman C', 'owner'],
    ['Boy', { height: 7 }, '7 m', 'height'],
    ['Açıklama', { note: 'başka' }, 'başka', 'note'],
  ])('is asked about, and both answers can be read (%s)', async (name, theirs, shown, field) => {
    const woods = await openGroups({
      values: () => ({
        ...{ height: 3, note: 'eski', owner: { id: 'o1', name: 'Orman A' }, plot: null },
        guards: { items: [{ ...byOther, id: 'g14', key: 'K-014', label: 'K-014' }] },
        signs: { items: [{ link: 'signs>s1', id: 's1', key: 'T-1', label: 'T-1' }] },
      }),
    })
    woods.byOther(2, theirs)
    click(at(2, name))
    press('Delete')
    await settle()
    const [line] = lines()
    expect(line?.textContent).toContain(`${shown} kalsın`)
    pressIn(line, 'Boşaltılsın')
    await settle()
    expect(lines()).toHaveLength(0)
    expect(Object.keys(woods.sent.at(-1)?.changes ?? {})).toEqual([field])
    expect(at(2, name).textContent).toBe('')
  })
})

describe('a number that stands in the cell already', () => {
  it('is asked for all the same: on another ground the same number is another record', async () => {
    const woods = await openGroups()
    typeAt('Parsel', 'P-1')
    await settle()
    typeAt('Bölge', 'B-2')
    await settle()
    expect([at(2, 'Bölge').textContent, at(2, 'Parsel').textContent]).toEqual(['B-2', 'P-1'])
    typeAt('Parsel', 'P-1')
    await settle()
    expect(woods.asked.names.at(-1)?.resolve).toEqual([{ text: 'P-1', with: { plot_of: 'b2' } }])
    expect(changes(woods).at(-1)).toEqual({ plot: { id: 'p21' } })
  })
})

describe('a text that the server does not read', () => {
  it.each([
    ['too long', 'K'.repeat(1001)],
    ['half a character', 'K-\uD800'],
  ])(
    '%s: it is not asked about, and nothing that is asked with it is refused',
    async (_, wrong) => {
      const woods = await openGroups()
      typeAt('1. bekçi', wrong)
      typeAt('2. bekçi', 'K-015')
      await settle()
      expect(woods.asked.names.flatMap(({ resolve }) => resolve.map((one) => one.text))).toEqual([
        'K-015',
      ])
      expect(changes(woods)).toEqual([{ guards: { set: [{ slot: 1, id: 'g15' }] } }])
      expect(lines()).toHaveLength(1)
      expect(lines()[0]?.textContent).toContain('bu numarada kayıt yok ya da size açık değil.')
    },
  )
})

it('why it was not saved is said with the name of the column once', async () => {
  await openGroups()
  typeAt('1. bekçi', 'K-01')
  await settle()
  expect(text('.write-status [role="alert"]')).toBe(
    'Kaydedilmedi. 1. bekçi: bu numarada kayıt yok ya da size açık değil.',
  )
})

describe('one that was chosen from the list', () => {
  /** 'K-01' is typed, and K-015 is taken; nobody has the number K-01 here, elsewhere somebody may. */
  async function chosen(): Promise<Awaited<ReturnType<typeof openGroups>>> {
    const woods = await openGroups()
    woods.answer = 'hold'
    click(at(2, '1. bekçi'))
    type('K-01')
    await pause()
    click(document.querySelectorAll('.cell-list li')[1] ?? document.body)
    expect(at(2, '1. bekçi').textContent).toBe('K-015')
    return woods
  }

  it('is never called by what was typed to find it: first by no number, then by its own', async () => {
    const woods = await chosen()
    woods.asked.held = []
    act(() => {
      woods.writes.store.forgetRead()
    })
    expect(at(2, '1. bekçi').textContent).toBe('Listeden seçtiğiniz kayıt')
    click(at(2, '1. bekçi'))
    press('F2')
    expect(box()?.value).toBe('')
    press('Escape')
    await act(async () => {
      for (const answer of woods.asked.held ?? []) answer()
      await Promise.resolve()
    })
    await settle()
    expect(at(2, '1. bekçi').textContent).toBe('K-015')
  })

  it('stands so in the list and on the button that writes it over what somebody else wrote', async () => {
    const woods = await openGroups()
    woods.byOther(2, {
      guards: { items: [{ link: 'x', id: 'g14', key: 'K-014', label: 'K-014', slot: 0 }] },
    })
    click(at(2, '1. bekçi'))
    type('K-01')
    await pause()
    click(document.querySelectorAll('.cell-list li')[1] ?? document.body)
    await settle()
    woods.asked.held = []
    act(() => {
      woods.writes.store.forgetRead()
    })
    const said = (): readonly (string | null | undefined)[] => [
      lines()[0]?.querySelector('.problem-typed')?.textContent,
      lines()[0]?.querySelector('.is-main')?.textContent,
    ]
    expect(said()).toEqual(['Listeden seçtiğiniz kayıt', 'Listeden seçtiğiniz kayıt yazılsın'])
    await act(async () => {
      for (const answer of woods.asked.held ?? []) answer()
      await Promise.resolve()
    })
    await settle()
    expect(said()).toEqual(['K-015', 'K-015 yazılsın'])
    pressIn(lines()[0], 'K-015 yazılsın')
    await settle()
    expect(changes(woods).at(-1)).toEqual({ guards: { set: [{ slot: 0, id: 'g15' }] } })
  })
})

describe('the list', () => {
  it('is asked for when the typing stops, and only the last answer counts', async () => {
    const woods = await openGroups()
    woods.asked.held = []
    click(at(2, '1. bekçi'))
    type('K')
    await pause(150)
    typeInto('K-')
    await pause(150)
    expect(woods.asked.lists).toHaveLength(0)
    await pause(60)
    typeInto('K-9')
    await pause()
    expect(woods.asked.lists.map((one) => 'search' in one && one.search)).toEqual(['K-', 'K-9'])
    const [first, second] = woods.asked.held
    await act(async () => {
      second?.()
      await Promise.resolve()
      first?.()
    })
    await settle()
    expect(options()).toEqual(['K-9', 'K-9'])
  })

  it('shows what tells them apart; the arrows go into it and back, typing leaves it', async () => {
    const woods = await openGroups()
    click(at(2, '1. bekçi'))
    press(' ')
    expect(box()?.value).toBe('')
    await pause()
    const [first] = document.querySelectorAll('.cell-list li')
    expect(first?.textContent).toBe('K-014Ad BirAktif')
    expect(first?.querySelector('.tag')?.className).toBe('tag tag-ok')
    press('ArrowUp')
    expect(marked()).toHaveLength(0)
    press('ArrowDown')
    press('ArrowDown')
    expect(marked()[0]?.textContent).toContain('K-015')
    expect(box()?.getAttribute('aria-activedescendant')).toBe(marked()[0]?.id)
    typeInto('K-014')
    expect(marked()).toHaveLength(0)
    await pause()
    press('ArrowDown')
    press('Tab')
    press('Escape')
    await settle()
    // Nobody is asked whom a chosen one means.
    expect(woods.asked.names).toHaveLength(0)
    expect(changes(woods)).toEqual([{ guards: { set: [{ slot: 0, id: 'g14' }] } }])
  })

  /** 'K' has its list, and the one of what is typed after it is on its way. */
  async function typedOn(name: string, first: string, rest: string): Promise<Grouped> {
    const woods = await openGroups()
    click(at(2, name))
    type(first)
    await pause()
    expect(options().length).toBeGreaterThan(1)
    woods.asked.held = []
    typeInto(first + rest)
    return woods
  }
  const answerLists = async ({ asked }: Grouped): Promise<void> => {
    await act(async () => {
      for (const answer of asked.held?.splice(0) ?? []) answer()
      await Promise.resolve()
    })
    await settle()
  }

  it.each([
    ['1. bekçi', 'K-0', '15', { guards: { set: [{ slot: 0, id: 'g15' }] } }],
    ['Sahibi', 'Orman', ' A', { owner: 'o1' }],
    ['Tabelalar', 'T', '-3', { signs: { add: [{ id: 's3' }], remove: [] } }],
  ])(
    'of a text that has been typed on since is not that of the text: nothing of it is chosen (%s)',
    async (name, first, rest, written) => {
      const woods = await typedOn(name, first, rest)
      // Both before it is asked for and while it is on its way.
      for (const ms of [0, 200]) {
        await pause(ms)
        press('ArrowDown')
        expect([marked().length, box()?.getAttribute('aria-activedescendant')]).toEqual([0, null])
        const option = document.querySelector('.cell-list li') ?? document.body
        hand('pointerdown', option, { by: 'touch' })
        hand('click', option, { by: 'touch' })
        click(option)
        expect(box()?.value).toBe(first + rest)
      }
      woods.asked.held = null
      press('Enter')
      press('Escape')
      await settle()
      expect(changes(woods)).toEqual([written])
    },
  )

  it('that comes under a finger is not what the finger was put on', async () => {
    const woods = await typedOn('1. bekçi', 'K-0', '15')
    await pause()
    hand('pointerdown', document.querySelector('.cell-list li') ?? document.body, { by: 'touch' })
    await answerLists(woods)
    expect(options()).toEqual(['K-015'])
    const option = document.querySelector('.cell-list li') ?? document.body
    hand('click', option, { by: 'touch' })
    expect(box()?.value).toBe('K-015')
    hand('pointerdown', option, { by: 'touch' })
    hand('click', option, { by: 'touch' })
    expect([box(), at(2, '1. bekçi').textContent]).toEqual([null, 'K-015'])
  })

  it('stays under whoever has gone into it, also when they tick one; back in the text it is that of the text', async () => {
    const woods = await typedOn('Tabelalar', 'T', '-')
    await pause()
    await answerLists(woods)
    press('ArrowDown')
    press('ArrowDown')
    press(' ')
    await pause()
    expect(box()?.value).toBe('T-2')
    expect([options(), marked()[0]?.textContent]).toEqual([['T-1', 'T-2', 'T-3'], 'T-2'])
    press('ArrowDown')
    press(' ')
    expect(box()?.value).toBe('T-2; T-3')
    for (let i = 0; i < 3; i += 1) press('ArrowUp')
    expect(marked()).toHaveLength(0)
    await pause()
    await answerLists(woods)
    press('ArrowDown')
    expect(marked()[0]?.textContent).toBe('T-1')
  })

  it('a press writes the one that was pressed, by its name until it is saved', async () => {
    const woods = await openGroups()
    woods.answer = 'hold'
    click(at(2, '1. bekçi'))
    press('F2')
    await pause()
    click(document.querySelectorAll('.cell-list li')[1] ?? document.body)
    expect(at(2, '1. bekçi').textContent).toBe('K-015')
    expect(changes(woods)).toEqual([{ guards: { set: [{ slot: 0, id: 'g15' }] } }])
  })
})

describe('a number that stands on another one', () => {
  const misfit: WoodsOptions['refuses'] = (asked, before) => {
    const { plot_of: ground, plot } = asked as Record<string, { readonly id: string } | null>
    const stands = (before['plot'] as { readonly items?: readonly object[] } | null)?.items ?? []
    if (ground == null || plot === null || stands.length === 0) return undefined
    const fields = ['plot', 'plot_of'].map((path) => ({ path, code: 'link_mismatch' }))
    return { recordRefusal: { fields } }
  }

  it('is offered and looked for beside what is typed there, once that is known', async () => {
    const woods = await openGroups()
    click(at(2, 'Bölge'))
    type('B-2')
    press('Tab')
    typeInto('P-1')
    press('Enter')
    press('Escape')
    await settle()
    expect(woods.asked.names.map(({ resolve }) => resolve[0])).toEqual([
      { text: 'B-2', with: {} },
      { text: 'P-1', with: { plot_of: 'b2' } },
    ])
    expect(changes(woods)).toEqual([{ plot_of: { id: 'b2' } }, { plot: { id: 'p21' } }])
  })

  it('waits as long as that one is wrong, and says for what', async () => {
    const woods = await openGroups()
    click(at(2, 'Bölge'))
    type('B-7')
    press('Tab')
    typeInto('P-1')
    await settle()
    await pause()
    expect(text('.cell-list-none')).toBe('Bölge belli olunca aranacak.')
    press('Enter')
    press('Escape')
    await settle()
    expect(at(2, 'Parsel').textContent).toBe('P-1')
    expect(at(2, 'Parsel').className).toContain('is-waiting')
    expect(text('.write-waits')).toBe('1 hücre, bağlı olduğu hücre düzeltilince kaydedilecek')
    click(at(2, 'Parsel'))
    expect(text('.write-hint')).toBe('Bölge belli olunca aranacak.')
    // Given up, it is not looked for on the one that stands there still.
    pressIn(lines()[0], 'Vazgeç')
    await settle()
    expect(lines()[0]?.textContent).toContain('vazgeçtiğiniz Bölge için yazılmıştı')
    pressIn(lines()[0], 'Yeniden dene')
    await settle()
    expect(changes(woods)).toEqual([{ plot: { id: 'p11' } }])
  })

  it('that does not fit the new one: asked whether it is emptied, and both go in one request', async () => {
    const woods = await openGroups({ refuses: misfit })
    click(at(2, 'Parsel'))
    type('P-2')
    press('Enter')
    press('Escape')
    await settle()
    click(at(2, 'Bölge'))
    type('B-2')
    press('Enter')
    press('Escape')
    await settle()
    const [line] = lines()
    expect(line?.textContent).toContain(
      'Parsel: P-2, yazdığınız Bölge altında değil. Parsel boşaltılsın mı?',
    )
    pressIn(line, 'Boşalt')
    await settle()
    expect(changes(woods).at(-1)).toEqual({ plot_of: { id: 'b2' }, plot: null })
    expect([at(2, 'Bölge').textContent, at(2, 'Parsel').textContent]).toEqual(['B-2', ''])
  })

  it('somebody else has changed only that one meanwhile: it is not said of both', async () => {
    const woods = await openGroups({ refuses: misfit })
    typeAt('Parsel', 'P-2')
    await settle()
    typeAt('Bölge', 'B-2')
    await settle()
    woods.byOther(2, {
      plot: { items: [{ link: 'x', id: 'p11', key: 'P-1', label: 'P-1' }], hasHidden: false },
    })
    pressIn(lines()[0], 'Boşalt')
    await settle()
    const said = lines().map((line) => line.textContent)
    expect(said).toHaveLength(2)
    expect(said[0]).toContain('bir başkası bu satırda, yazdığınızla ilgili bir bilgiyi değiştirdi')
    expect(said[0]).not.toContain('burayı')
    expect(said[1]).toContain('Siz yazarken bir başkası burayı P-1 yaptı.')
  })

  it('that this person may not empty is only told', async () => {
    const stood = {
      ...{ hasHidden: false },
      items: [{ link: 'l', id: 'p12', key: 'P-2', label: 'P-2' }],
    }
    await openGroups({
      ...{ refuses: misfit, writable: () => ['plot_of'] },
      values: () => ({ plot_of: null, plot: stood }),
    })
    click(at(2, 'Bölge'))
    type('B-2')
    press('Enter')
    press('Escape')
    await settle()
    expect(lines()[0]?.textContent).toContain('bağlı olduğu öteki kayıtlarla uyuşmuyor')
    expect(lines()[0]?.textContent).not.toContain('Boşalt')
  })
})

describe('who may not', () => {
  it('a place that is taken by somebody they do not see is locked, the one beside it is not', async () => {
    const hidden = { items: [], hasHidden: true, hiddenSlots: [0] }
    const woods = await openGroups({ values: () => ({ guards: hidden }) })
    const cell = at(2, '1. bekçi')
    expect(cell.textContent).toContain('Kapalı')
    expect(cell.className).toContain('is-locked')
    click(cell)
    press('K')
    expect(box()).toBeNull()
    press('Delete')
    await settle()
    expect(woods.sent).toHaveLength(0)
    click(at(2, '2. bekçi'))
    press('K')
    expect(box()?.value).toBe('K')
  })

  it('nor is the one record of a cell that they do not see written over', async () => {
    const hidden = { items: [], hasHidden: true }
    const woods = await openGroups({ values: () => ({ plot_of: null, plot: hidden }) })
    const cell = at(2, 'Parsel')
    expect(cell.className).toContain('is-locked')
    click(cell)
    press('P')
    expect(box()).toBeNull()
    press('Delete')
    await settle()
    expect(woods.sent).toHaveLength(0)
  })
})

describe('several in a cell', () => {
  it('are typed with a sign between them, or ticked; what stays is not sent', async () => {
    const woods = await openGroups()
    click(at(2, 'Tabelalar'))
    type('T-1; T-2')
    press('Enter')
    press('Escape')
    await settle()
    expect(at(2, 'Tabelalar').textContent).toBe('T-1, T-2')
    click(at(2, 'Tabelalar'))
    press('F2')
    expect(box()?.value).toBe('T-1; T-2')
    await pause()
    const ticked = (): readonly (string | null)[] =>
      [...document.querySelectorAll('.cell-list li')].map((one) =>
        one.getAttribute('aria-selected'),
      )
    expect(ticked()).toEqual(['true', 'true', 'false'])
    press('ArrowDown')
    press(' ')
    expect(box()?.value).toBe('T-2')
    await pause()
    press('ArrowDown')
    press('ArrowDown')
    press(' ')
    expect(box()?.value).toBe('T-2; T-3')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([
      { signs: { add: [{ id: 's1' }, { id: 's2' }], remove: [] } },
      { signs: { add: [{ id: 's3' }], remove: ['signs>s1'] } },
    ])
    expect(woods.asked.names).toHaveLength(1)
  })
})

describe('a company', () => {
  it('with which others see the record is written once the person has said yes', async () => {
    const woods = await openGroups()
    click(at(2, 'Sahibi'))
    type('Orman A')
    press('Enter')
    typeInto('Orman B')
    press('Enter')
    press('Escape')
    await settle()
    expect(changes(woods)).toEqual([{ owner: 'o1' }])
    const [line] = lines()
    expect(line?.textContent).toContain('kaydı projedeki bütün taraflar görecek')
    pressIn(line, 'Bütün taraflar görsün')
    await settle()
    expect(changes(woods).at(-1)).toEqual({ owner: 'o2' })
    expect(at(3, 'Sahibi').textContent).toBe('Orman B')
  })

  it('that somebody else has changed since: the yes to the others is no yes to that', async () => {
    const woods = await openGroups()
    typeAt('Sahibi', 'Orman B')
    await settle()
    woods.byOther(2, { owner: { id: 'o3', name: 'Orman C' } })
    await woods.renew()
    pressIn(lines()[0], 'Bütün taraflar görsün')
    await settle()
    expect(changes(woods)).toEqual([])
    expect(lines()[0]?.textContent).toContain('Siz yazarken bir başkası burayı Orman C yaptı.')
    pressIn(lines()[0], 'Orman B yazılsın')
    await settle()
    expect(changes(woods)).toEqual([{ owner: 'o2' }])
  })

  it('while it is asked who will see it, the cell says what stands there, also when others change that', async () => {
    const woods = await openGroups()
    typeAt('Sahibi', 'Orman A')
    await settle()
    typeAt('Sahibi', 'Orman B')
    await settle()
    click(at(2, 'Sahibi'))
    const tip = (): string => document.querySelector('.cell-popup')?.textContent ?? 'none'
    expect(tip()).toContain('Eski değer duruyor: Orman A.')
    expect(tip()).toContain('Karar vermek için')
    woods.byOther(2, { owner: { id: 'o3', name: 'Orman C' } })
    await woods.renew()
    expect(tip()).toContain('Eski değer duruyor: Orman C.')
    press('F2')
    expect(tip()).toContain('Eski değer duruyor: Orman C.')
  })

  it('of that name there is none', async () => {
    await openGroups()
    click(at(2, 'Sahibi'))
    type('Orman Z')
    press('Enter')
    press('Escape')
    await settle()
    expect(lines()[0]?.textContent).toContain('Projede böyle bir taraf yok.')
  })
})
