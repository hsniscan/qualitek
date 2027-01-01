import { describe, expect, it } from 'vitest'
import type { MappingDocument, SavedMapping } from '../../api/imports-schema.ts'
import { rowsOf as rowsOfFile } from '../problems/test-problems.ts'
import type { SheetWork } from '../sheet-work.ts'
import type { FixProposal } from './contract.ts'
import type { FixesView } from './fix-work.ts'
import {
  DAY,
  fixesIn,
  good,
  GOOD,
  HEAD,
  inShort,
  LATER,
  LENT,
  rowsOf,
  sentBy,
  tellAll,
  workWith,
  type Cells,
} from './test-fixes.ts'

// Values in a wrong column of the file: what is proposed of them, and that nothing moves unasked (decision 0034 §4b;
// X43, X44).

/** planted, felled, keeper, kind, height, owner, seed, note */
const row = (...cells: Cells): Cells => [...cells, ...GOOD.slice(cells.length)]
const shorts = ({ proposals }: FixesView): readonly string[] => proposals.map(inShort)
const SWAPPED = row(DAY, 'Ann', LATER)
const say = (work: SheetWork, at: number, to?: string): void => {
  const { id = '' } = work.findFixes().proposals[at] ?? {}
  work.sayFix(to === undefined ? { id, do: 'move' } : { id, do: 'move', to })
}

describe('what is proposed', () => {
  it('is nothing of a file whose values stand where they belong', async () => {
    const { fixes } = await fixesIn(rowsOf(...good(4)))
    expect(fixes).toEqual({ proposals: [], wrong: [], isSeen: true })
  })

  it('is one proposal for all rows with two columns in each other’s place', async () => {
    const { fixes } = await fixesIn(
      rowsOf(...good(5), SWAPPED, SWAPPED, row(DAY, 'K-14', '12.05.2026')),
    )
    expect(shorts(fixes)).toEqual(['felled>keepers[0] keepers[0]>felled 3'])
    expect(fixes.proposals[0]).toMatchObject({ origin: 'rule', said: null, last: null })
  })

  it('is one proposal for a block that has moved by a column', async () => {
    const { fixes } = await fixesIn(
      rowsOf(...good(5), row(DAY, null, LATER, 'Ann', 'Oak'), row(null, null, LATER, 'Ann', 'Oak')),
    )
    // With both days empty the block still says where its day goes.
    expect(shorts(fixes)).toEqual(['keepers[0]>felled kind>keepers[0] height>kind 2'])
  })

  it('is a single value with the one empty place it fits, and a question where there are two', async () => {
    const { fixes } = await fixesIn(
      rowsOf(
        ...good(6),
        row(DAY, 'Ann', null),
        row(DAY, null, 'Ann', 'Oak', LATER),
        row(null, null, 'Ann', 'Oak', '12.05.2026'),
      ),
    )
    expect(shorts(fixes)).toEqual([
      'felled>keepers[0] 1',
      'height>felled 1',
      'height>planted|felled? 1',
    ])
  })

  it('asks where a number of two lists goes, and knows none of several records', async () => {
    const rows = (text: string): readonly Cells[] =>
      rowsOf(...good(4), row(DAY, text, null, 'Oak', 3, 'North Co', null))
    expect(shorts((await fixesIn(rows('both'))).fixes)).toEqual(['felled>keepers[0]|seed? 1'])
    expect(shorts((await fixesIn(rows('two'))).fixes)).toEqual([])
  })

  it('never goes over a value, and two values never to one place', async () => {
    const { fixes } = await fixesIn(
      rowsOf(...good(6), row(DAY, LATER, 'Ann', 'Oak', LATER), row(DAY, null, DAY, 'Oak', LATER)),
    )
    // The first has no empty place. Of the second either may go there, and the person says which.
    expect(shorts(fixes)).toEqual(['keepers[0]>felled? 1', 'height>felled? 1'])
  })

  it('knows neither a number nor a plain text, nor only digits as a day', async () => {
    const { fixes } = await fixesIn(
      rowsOf(
        ...good(6),
        row(DAY, '3.2', 'Ann', 'Oak', null),
        row(null, LATER, 12052026),
        row('H-9', null),
      ),
    )
    expect(shorts(fixes)).toEqual([])
  })

  it('leaves the number, the company, and a link whose number stands in for a part of it, alone', async () => {
    const rows = rowsOf(
      ...good(5),
      row(DAY, 'North Co', 'Ann', 'Oak', 3, null),
      row(DAY, 'F-1', null, 'Oak', 3, LATER),
    ).map((cells): Cells => [...cells, cells === HEAD ? 'Region' : null])
    const own: Cells = [null, 'Ann', ...row(DAY, LATER, null), null]
    const { fixes } = await fixesIn(
      [HEAD, ...rows.slice(1), own].with(0, [...HEAD, 'Region']),
      LENT,
    )
    const lent = [HEAD, ...rows.slice(1)].with(0, [...HEAD, 'Region'])
    const text = JSON.stringify([fixes, (await fixesIn(lent, LENT)).fixes])
    for (const path of ['forest', 'tree', 'owner', 'region'])
      expect(text).not.toContain(`"${path}"`)
    const wrong = lent.map((cells, at): Cells =>
      at === 1 ? cells.with(-1, LATER).with(3, null) : cells,
    )
    expect(shorts((await fixesIn(wrong, LENT)).fixes)).toEqual([])
  })

  it('says that the mapping is wrong where most of a column does not fit', async () => {
    const { fixes } = await fixesIn(rowsOf(...Array.from({ length: 4 }, () => SWAPPED)))
    expect(fixes).toMatchObject({ proposals: [], wrong: ['felled', 'keepers[0]'], isSeen: false })
  })

  it('does not say so of records that are not there yet, nor of spellings that are asked about', async () => {
    const { fixes } = await fixesIn(
      rowsOf(...Array.from({ length: 4 }, () => row(DAY, LATER, 'New one', 'R'))),
    )
    expect(fixes).toMatchObject({ proposals: [], wrong: [] })
  })

  it('asks the server about each text once, and about no day', async () => {
    const work = await workWith(rowsOf(...good(30), SWAPPED, row(DAY, 'no such', 'Ann')))
    const asked = tellAll(work)
    expect(asked.toSorted()).toEqual(
      [
        ...['keepers[0] Ann', 'keepers[0] no such'],
        ...['seed Ann', 'seed S-7', 'seed no such'],
      ].toSorted(),
    )
    work.findFixes()
    expect(tellAll(work)).toEqual([])
  })
})

describe('what is moved', () => {
  it('is nothing before the person has ticked it and gone on', async () => {
    const { work } = await fixesIn(rowsOf(...good(3), SWAPPED))
    const before = { felled: 'red Ann', 'keepers[0]': '2026-06-20' }
    expect(sentBy(work).get(5)).toMatchObject(before)
    say(work, 0)
    expect(sentBy(work).get(5)).toMatchObject(before)
    work.goOnFromFixes()
    expect(sentBy(work).get(5)).toMatchObject({ felled: '2026-06-20', 'keepers[0]': 'Ann' })
    expect(sentBy(work).get(4)).toMatchObject({ felled: '2026-06-20', 'keepers[0]': 'Ann' })
    const { id = '' } = work.findFixes().proposals[0] ?? {}
    work.sayFix({ id, do: 'leave' })
    work.goOnFromFixes()
    expect(sentBy(work).get(5)).toMatchObject(before)
  })

  it('takes the place that was chosen, and no other answer', async () => {
    const { work } = await fixesIn(rowsOf(...good(3), row(null, null, 'Ann', 'Oak', LATER)))
    say(work, 0)
    say(work, 0, 'kind')
    expect(work.findFixes().proposals[0]?.said).toBeNull()
    say(work, 0, 'felled')
    work.goOnFromFixes()
    expect(sentBy(work).get(5)).toMatchObject({ felled: '2026-06-20' })
    expect(sentBy(work).get(5)).not.toHaveProperty('planted')
    expect(sentBy(work).get(5)).not.toHaveProperty('height')
  })

  it('gives one place to one of two values only', async () => {
    const { work } = await fixesIn(rowsOf(...good(4), row(null, null, DAY, 'Oak', LATER)))
    say(work, 0, 'felled')
    expect(work.findFixes().proposals[1]?.closed).toContain('felled')
    say(work, 1, 'felled')
    expect(work.findFixes().proposals[1]?.said).toBeNull()
    say(work, 1, 'planted')
    work.goOnFromFixes()
    expect(sentBy(work).get(6)).toMatchObject({ felled: '2026-05-12', planted: '2026-06-20' })
  })

  it('asks how a day is written once it stands in a column that says nothing of it', async () => {
    const { work } = await fixesIn(rowsOf(...good(3), row(DAY, 'Ann', '05.06.2026')))
    expect(work.questions().questions).toEqual([])
    say(work, 0)
    work.goOnFromFixes()
    const { questions, isReady } = work.questions()
    expect(isReady).toBe(false)
    expect(questions.map(({ doubt }) => [doubt.kind, doubt.columns])).toEqual([
      ['date_order', ['felled']],
    ])
    work.answer(0, 'day')
    tellAll(work)
    // The answer is about what was moved: the proposal is the same one, and its answer stands.
    expect(work.findFixes()).toMatchObject({ isSeen: true, proposals: [{ said: { do: 'move' } }] })
    expect(sentBy(work).get(5)).toMatchObject({ felled: '2026-06-05' })
  })

  it.each([
    ['day', '25.06.2026', '2026-06-05'],
    ['month', '06.25.2026', '2026-05-06'],
  ] as const)(
    'only suggests by a moved day that the %s is first: what stands in the column is still asked about',
    async (order, moved, read) => {
      const { work } = await fixesIn(
        rowsOf(...good(3), row(DAY, '05.06.2026', 'Ann'), row(DAY, 'Ann', moved)),
      )
      say(work, 0)
      work.goOnFromFixes()
      const { questions, isReady } = work.questions()
      expect(isReady).toBe(false)
      expect(questions).toMatchObject([
        { doubt: { kind: 'date_order', columns: ['felled'], chosen: null }, marked: order },
      ])
      expect(work.acceptMarked().isReady).toBe(true)
      const sent = sentBy(work)
      expect(sent.get(5)).toMatchObject({ felled: read })
      expect(sent.get(6)).toMatchObject({ felled: '2026-06-25' })
    },
  )

  it('asks nothing of a day that is moved and can be read in one way only', async () => {
    const { work } = await fixesIn(rowsOf(...good(3), row(DAY, 'Ann', '25.06.2026')))
    say(work, 0)
    work.goOnFromFixes()
    expect(work.questions()).toMatchObject({ questions: [], isReady: true })
    expect(sentBy(work).get(5)).toMatchObject({ felled: '2026-06-25' })
  })

  it('suggests nothing where the days that were moved say two things', async () => {
    const { work } = await fixesIn(
      rowsOf(
        ...good(5),
        row(DAY, '05.06.2026', 'Ann'),
        row(DAY, 'Ann', '25.06.2026'),
        row(DAY, 'Ann', '06.25.2026'),
      ),
    )
    say(work, 0)
    work.goOnFromFixes()
    expect(work.questions()).toMatchObject({ isReady: false, questions: [{ marked: null }] })
  })

  it('moves nothing by a yes that was changed after the person had gone on', async () => {
    const { work } = await fixesIn(
      rowsOf(...good(8), SWAPPED, row(null, null, 'Ann', 'Oak', LATER)),
    )
    say(work, 0)
    say(work, 1, 'felled')
    work.goOnFromFixes()
    expect(work.findFixes().isSeen).toBe(true)
    say(work, 1, 'planted')
    // The other one was ticked before, and waits for the same yes.
    expect(work.findFixes()).toMatchObject({
      isSeen: false,
      proposals: [{ said: { do: 'move' } }, { said: { to: 'planted' } }],
    })
    expect(sentBy(work).get(10)).toMatchObject({ felled: 'red Ann' })
    work.goOnFromFixes()
    expect(sentBy(work).get(10)).toMatchObject({ 'keepers[0]': 'Ann' })
  })

  it('moves none of the others while a spelling has opened the page again', async () => {
    const { work, fixes } = await fixesIn(
      rowsOf(
        ...good(8),
        SWAPPED,
        SWAPPED,
        row(DAY, 'Oak', 'Ann', null),
        row(DAY, 'O.', 'Ann', null),
        row(DAY, LATER, 'Ann', 'O.'),
      ),
    )
    expect(shorts(fixes)).toEqual(['felled>keepers[0] keepers[0]>felled 2', 'felled>kind 1'])
    say(work, 0)
    say(work, 1)
    work.goOnFromFixes()
    expect(sentBy(work).get(10)).toMatchObject({ 'keepers[0]': 'Ann' })
    const [asked] = work.questions().spellings.lists[0]?.asked ?? []
    work.saySpelling(asked?.id ?? '', 'oak')
    tellAll(work)
    // That of two rows is another question; the yes to the swap stands, and nothing moves before they go on.
    expect(work.findFixes()).toMatchObject({
      isSeen: false,
      proposals: [{ said: { do: 'move' } }, { said: null }],
    })
    expect(sentBy(work).get(10)).toMatchObject({ felled: 'red Ann' })
    work.goOnFromFixes()
    expect(sentBy(work).get(10)).toMatchObject({ 'keepers[0]': 'Ann' })
  })

  it('asks about a spelling only where it stands after it was moved', async () => {
    const { work } = await fixesIn(
      rowsOf(...good(4), row(DAY, LATER, null, 'Ann'), row(DAY, LATER, 'Ann', 'R')),
    )
    const texts = (): readonly string[] =>
      work.questions().spellings.lists.flatMap(({ asked }) => asked.map(({ text }) => text))
    expect(texts()).toEqual(['Ann', 'R'])
    say(work, 0)
    work.goOnFromFixes()
    expect(texts()).toEqual(['R'])
  })

  it('knows a spelling by what was said of it, and then asks about those rows anew', async () => {
    const { work, fixes } = await fixesIn(
      rowsOf(
        ...good(4),
        row(DAY, 'Oak', 'Ann', null),
        row(DAY, 'O.', 'Ann', null),
        row(DAY, LATER, 'Ann', 'O.'),
      ),
    )
    expect(shorts(fixes)).toEqual(['felled>kind 1'])
    say(work, 0)
    work.goOnFromFixes()
    const [asked] = work.questions().spellings.lists[0]?.asked ?? []
    work.saySpelling(asked?.id ?? '', 'oak')
    tellAll(work)
    // A second row: what was ticked for one is no yes to two.
    const again = work.findFixes()
    expect(shorts(again)).toEqual(['felled>kind 2'])
    expect(again).toMatchObject({ isSeen: false, proposals: [{ said: null }] })
    expect(sentBy(work).get(6)).toMatchObject({ felled: 'red Oak' })
  })
})

describe('a proposal of somebody else (X44)', () => {
  const suggested = (more: Partial<FixProposal>): FixProposal => ({
    ...{ id: 'a', origin: 'suggested', moves: [{ from: 'note', to: 'height' }], choices: null },
    ...{ rows: [[5, 6]], count: 99, examples: [], ...more },
  })
  const ROWS = rowsOf(
    ...good(3),
    row(DAY, LATER, 'Ann', 'Oak', null, 'North Co', 'S-7', '12'),
    row(DAY, LATER, 'Ann', 'Oak', 4, 'North Co', 'S-7', '13'),
  )
  const withOne = async (one: FixProposal): Promise<SheetWork> => {
    const work = await workWith(ROWS)
    work.suggestFixes([one])
    tellAll(work)
    return work
  }

  it('is shown with the rows that pass, and moves nothing before it is ticked', async () => {
    const work = await withOne(suggested({}))
    const { proposals, isSeen } = work.findFixes()
    expect(isSeen).toBe(false)
    // Its second row has a height, and what it says of their number is not taken from it.
    expect(proposals).toMatchObject([{ origin: 'suggested', count: 1, said: null }])
    expect(work.fixRows(proposals[0]?.id ?? '', 0, 9)).toEqual([
      { row: 5, key: ['F-1', 'T4'], cells: { note: '12', height: '' } },
    ])
    expect(sentBy(work).get(5)).not.toHaveProperty('height')
    say(work, 0)
    work.goOnFromFixes()
    expect(sentBy(work).get(5)).toMatchObject({ height: 12 })
    expect(sentBy(work).get(6)).toMatchObject({ height: 4, note: '13' })
  })

  it.each<[string, Partial<FixProposal>]>([
    ['to a place that has a value', { rows: [[6, 6]] }],
    ['from an empty cell', { moves: [{ from: 'height', to: 'note' }], rows: [[5, 5]] }],
    ['of the number', { moves: [{ from: 'tree', to: 'height' }] }],
    ['into the number', { moves: [{ from: 'note', to: 'tree' }] }],
    ['of the company', { moves: [{ from: 'owner', to: 'height' }] }],
    ['to a column the file does not have', { moves: [{ from: 'note', to: 'nowhere' }] }],
    [
      'of two values to one place',
      {
        moves: [
          { from: 'note', to: 'height' },
          { from: 'seed', to: 'height' },
        ],
      },
    ],
    ['to where it stands', { moves: [{ from: 'note', to: 'note' }] }],
    ['of nothing', { moves: [] }],
    ['of a choice that does not say from where', { moves: [], choices: ['height'] }],
    ['of rows that are not there', { rows: [[90, 99]] }],
  ])('is not shown %s', async (_, more) => {
    const work = await withOne(suggested(more))
    expect(work.findFixes()).toEqual({ proposals: [], wrong: [], isSeen: true })
  })

  it('may ask for the place as well', async () => {
    const work = await withOne(
      suggested({
        ...{ moves: [], choices: ['height'] },
        examples: [{ row: 5, cells: { note: '12', height: '' } }],
      }),
    )
    expect(work.findFixes().proposals.map(inShort)).toEqual(['note>height? 1'])
  })
})

describe('what is kept of it', () => {
  const keep = async (work: SheetWork, document?: MappingDocument): Promise<SavedMapping> => {
    const kept = await work.mappingToKeep(null)
    if (kept === null) throw new Error('nothing is kept')
    return {
      ...{ id: 'm', name: 'trees.xlsx', sheetName: null, headerHash: kept.headerHash },
      ...{ usedAt: '2026-12-31T09:00:00Z', version: 1, document: document ?? kept.document },
    }
  }
  const ROWS = rowsOf(
    ...good(6),
    SWAPPED,
    row(null, null, 'Ann', 'Oak', LATER),
    row(DAY, LATER, 'Oak', null),
  )
  const answered = async (): Promise<SheetWork> => {
    const { work } = await fixesIn(ROWS)
    say(work, 0)
    say(work, 1, 'felled')
    work.goOnFromFixes()
    return work
  }

  it('is the answer to each; the next time it stands beside it, and nothing is ticked', async () => {
    const saved = await keep(await answered())
    const both = ['planted', 'felled'].map((to) => ({ from: 'height', to }))
    expect(saved.document.fixes).toEqual([
      {
        moves: [
          { from: 'felled', to: 'keepers[0]' },
          { from: 'keepers[0]', to: 'felled' },
        ],
        ...{ choices: null, answer: 'move', origin: 'person' },
      },
      { moves: both, choices: ['planted', 'felled'], answer: 'felled', origin: 'person' },
      {
        moves: [{ from: 'keepers[0]', to: 'kind' }],
        ...{ choices: null, answer: 'leave', origin: 'person' },
      },
    ])
    const next = await workWith(ROWS)
    await next.recognise([saved])
    tellAll(next)
    const fixes = next.findFixes()
    expect(fixes.isSeen).toBe(false)
    expect(fixes.proposals.map(({ said, last }) => [said, last])).toEqual([
      [null, 'move'],
      [null, 'felled'],
      [null, 'leave'],
    ])
    expect(sentBy(next).get(8)).toMatchObject({ felled: 'red Ann' })
  })

  it('takes nothing that was only suggested, and keeps what this file does not have', async () => {
    const saved = await keep(await answered())
    const gone = { ...saved.document.fixes[0], moves: [{ from: 'note', to: 'seed' }] }
    const fixes = [
      ...saved.document.fixes.map((one) => ({ ...one, origin: 'suggested' as const })),
      gone as MappingDocument['fixes'][number],
    ]
    const work = await workWith(ROWS)
    await work.recognise([{ ...saved, document: { ...saved.document, fixes } }])
    tellAll(work)
    expect(work.findFixes().proposals.map(({ last }) => last)).toEqual([null, null, null])
    say(work, 0)
    work.goOnFromFixes()
    const { document } = await keep(work)
    expect(document.fixes).toHaveLength(4)
    expect(document.fixes).toContainEqual(gone)
    expect(document.fixes.filter(({ origin }) => origin === 'suggested')).toEqual([])
  })
})

describe('by chance', () => {
  /** The same numbers every time. */
  const chance = (seed: number) => {
    let state = seed
    return (most: number): number => {
      state = (state * 1103515245 + 12345) % 2147483648
      return Math.floor((state / 2147483648) * most)
    }
  }
  const PATHS = ['planted', 'felled', 'keepers[0]', 'kind', 'height', 'owner', 'seed', 'note']
  const POOL: Cells = [
    null,
    null,
    DAY,
    LATER,
    'Ann',
    'K-14',
    'Oak',
    'Pine',
    'S-7',
    'both',
    7,
    'free',
  ]
  it('no value moves unasked, and none goes over another one', async () => {
    let moved = 0
    for (let seed = 1; seed <= 150; seed += 1) {
      const next = chance(seed)
      const wild = Array.from({ length: 8 }, () =>
        GOOD.map((cell, at) =>
          // The company is as it is; of the others about half are anything.
          at === 5 || next(2) === 0 ? cell : (POOL[next(POOL.length)] ?? null),
        ),
      )
      const rows = rowsOf(...good(16), ...wild)
      const { work, fixes } = await fixesIn(rows)
      const before = sentBy(work)
      const taken = new Map<number, Map<string, string>>()
      for (const { id, moves, from, choices } of fixes.proposals) {
        if (next(3) === 0) continue
        const to = choices?.[next(choices.length)]
        const said = work
          .sayFix(to === undefined ? { id, do: 'move' } : { id, do: 'move', to })
          .proposals.find((one) => one.id === id)?.said
        if (said?.do !== 'move') continue
        const own = to === undefined ? moves : [{ from: from ?? '', to }]
        for (const { row: at } of work.fixRows(id, 0, 99)) {
          const ofRow = taken.get(at) ?? new Map<string, string>()
          for (const one of own) {
            expect(ofRow.has(one.to)).toBe(false)
            ofRow.set(one.to, one.from)
          }
          taken.set(at, ofRow)
        }
      }
      work.goOnFromFixes()
      const after = sentBy(work)
      for (const [at, cells] of before) {
        const ofRow = taken.get(at) ?? new Map<string, string>()
        const raw = (path: string): unknown => rows[at - 1]?.[PATHS.indexOf(path) + 2] ?? null
        for (const [to] of ofRow) {
          moved += 1
          // It was empty, or its own value has gone somewhere else with a yes.
          expect(raw(to) === null || [...ofRow.values()].includes(to)).toBe(true)
        }
        for (const path of PATHS) {
          if (ofRow.has(path) || [...ofRow.values()].includes(path)) continue
          expect(after.get(at)?.[path]).toEqual(cells[path])
        }
      }
    }
    expect(moved).toBeGreaterThan(100)
  }, 30_000)
})

describe('a large file', () => {
  it('of 10,000 rows is looked through in a moment', async () => {
    const all = Array.from({ length: 10_000 }, (_, at) => (at % 9 === 0 ? SWAPPED : GOOD))
    const work = await workWith(rowsOf(...all))
    work.questions()
    const began = performance.now()
    tellAll(work)
    const { proposals } = work.findFixes()
    expect(proposals.map(({ count }) => count)).toEqual([1112])
    say(work, 0)
    work.goOnFromFixes()
    expect(performance.now() - began).toBeLessThan(5000)
  }, 30_000)
})

describe('the file of what is not written', () => {
  it('has the cells as they were, and not where they were moved', async () => {
    const { work } = await fixesIn(rowsOf(...good(3), row(DAY, 'Ann', LATER, 'Oak', 'tall')))
    say(work, 0)
    work.goOnFromFixes()
    work.startCompare()
    const next = work.nextCompare(null, 400)
    const { rows } = JSON.parse(next?.text ?? '') as { rows: { row: number }[] }
    work.compared(
      rows.map((one) => ({
        ...{ row: one.row, links: {}, texts: {}, many: [], kept: [], doubts: [] },
        ...{ is: 'refused', code: 'not_found', fields: [] },
      })),
    )
    work.settle()
    const file = await rowsOfFile(work.problemFile(new Map()))
    expect(file.at(-1)?.cells.slice(3, 5)).toEqual(['Ann', LATER])
  })
})
