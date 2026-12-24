import { describe, expect, it } from 'vitest'
import { NO_ANSWERS, type Answers } from './answers.ts'
import { columnsOf } from './column.ts'
import { howRead, inWords, type AskedInWords } from './how-read.ts'
import { askedOf, withChoice, withMarked, type Asked, type Question } from './questions.ts'
import { readBlock } from './read-block.ts'
import type { PasteTarget } from './headings.ts'
import { CONTEXT, FOREST, PLOT, rowsOf, said, target, TREE } from './test-sheet.ts'

// The questions as they stand on the page (decision 0027, section 6).

const DAY = target('day', 'Day', { type: 'date' })
const OTHER_DAY = target('felled', 'Felled', { type: 'date' })
const SHARE = target('share', 'Share', { type: 'number', unit: '%', decimals: 2 })

const nameOf = (path: string): string => path.toUpperCase()

interface Page {
  readonly ask: (answers: Answers) => Asked
  readonly read: (answers: Answers) => readonly unknown[]
}
function on(cells: readonly (readonly string[])[], ...targets: readonly PasteTarget[]): Page {
  const rows = rowsOf(cells)
  const columns = columnsOf(
    targets.map(({ path }) => path),
    targets,
  )
  const ask = (answers: Answers): Asked => askedOf(rows, columns, answers, CONTEXT)
  const read = (answers: Answers): readonly unknown[] =>
    readBlock(rows, ask(answers).doubts, CONTEXT).map(({ cells: all }) =>
      Object.values(all).map((cell) => said(cell)),
    )
  return { ask, read }
}
const first = ({ questions }: Asked): Question => {
  const [one] = questions
  if (one === undefined) throw new Error('nothing is asked')
  return one
}

describe('a question that is answered with "do not write this column"', () => {
  const { ask, read } = on([['12.08.2026'], ['1.2.2026']], DAY)
  const skipped = withChoice(NO_ANSWERS, first(ask(NO_ANSWERS)), 'skip')

  it('stays where it is, with that marked, and leaves nothing open', () => {
    const now = ask(skipped)
    expect(now.questions).toHaveLength(1)
    expect(first(now)).toMatchObject({ isSkipped: true, marked: 'skip' })
    expect(now.isReady).toBe(true)
    expect(now.doubts.columns).toEqual([])
    expect(read(skipped)).toEqual([[], []])
  })

  it('is answered otherwise by another choice', () => {
    const again = withChoice(skipped, first(ask(skipped)), 'day')
    expect(first(ask(again))).toMatchObject({ isSkipped: false, marked: 'day' })
    expect(read(again)).toEqual([['2026-08-12'], ['2026-02-01']])
  })

  it('takes the second question about the same column with it', () => {
    // which sign, and what 0,25 is
    const both = on([['0,250'], ['1.000']], SHARE)
    const before = both.ask(NO_ANSWERS)
    expect(before.questions.map(({ doubt }) => doubt.kind)).toEqual(['decimal_sign', 'percent'])
    const now = both.ask(withChoice(NO_ANSWERS, first(before), 'skip'))
    expect(now.questions.map(({ doubt }) => doubt.kind)).toEqual(['decimal_sign'])
    expect(now.isReady).toBe(true)
  })

  it('that was given to one of two columns only is open for both', () => {
    const two = on([['12.08.2026', '12.08.2026']], DAY, OTHER_DAY)
    const { basis } = first(two.ask(NO_ANSWERS)).doubt
    const now = two.ask({ ...NO_ANSWERS, skipped: { day: basis } })
    expect(first(now)).toMatchObject({ isSkipped: false, marked: null })
    expect(now.isReady).toBe(false)
    const answers = withChoice({ ...NO_ANSWERS, skipped: { day: basis } }, first(now), 'month')
    expect(two.read(answers)).toEqual([['2026-12-08', '2026-12-08']])
    expect(two.ask(answers).isReady).toBe(true)
  })
})

describe('what is only suggested', () => {
  const { ask, read } = on([['12.08.2026'], ['12.13.2026']], DAY)

  it('is marked and is no answer', () => {
    const now = ask(NO_ANSWERS)
    expect(first(now)).toMatchObject({ marked: 'month' })
    expect(first(now).doubt.chosen).toBeNull()
    expect(now.isReady).toBe(false)
    expect(read(NO_ANSWERS)[0]).toEqual(['!ambiguous_date'])
  })

  it('leaves the page open also where the other columns have their answer', () => {
    // The same question for two columns, one of which was left out in the part before.
    const two = on(
      [
        ['12.08.2026', '12.08.2026'],
        ['12.13.2026', '12.13.2026'],
      ],
      DAY,
      OTHER_DAY,
    )
    const { basis } = first(two.ask(NO_ANSWERS)).doubt
    const partly: Answers = {
      ...NO_ANSWERS,
      skipped: { day: basis },
      dateOrder: { felled: { choice: 'day', basis } },
    }
    const now = two.ask(partly)
    expect(first(now)).toMatchObject({ marked: 'month', isSkipped: false })
    expect(now.isReady).toBe(false)
  })

  it('is one once the person goes on', () => {
    const answers = withMarked(NO_ANSWERS, ask(NO_ANSWERS))
    expect(ask(answers).isReady).toBe(true)
    expect(read(answers)).toEqual([['2026-12-08'], ['2026-12-13']])
  })

  it('does not answer a question that comes up only then', () => {
    // As empty cells the dashes ask a question of their own: what the plot of these rows is.
    const parts = on(
      [
        ['F1', 'P1', '1'],
        ['F1', '-', '2'],
      ],
      ...[FOREST, PLOT, TREE],
    )
    const said = withChoice(NO_ANSWERS, first(parts.ask(NO_ANSWERS)), 'empty')
    const now = parts.ask(withMarked(said, parts.ask(NO_ANSWERS)))
    expect(now.questions.map(({ doubt, marked }) => [doubt.kind, marked])).toEqual([
      ['nothing', 'empty'],
      ['empty_part', null],
    ])
    expect(now.isReady).toBe(false)
  })

  it('leaves what is open open', () => {
    const open = on([['12.08.2026']], DAY)
    expect(withMarked(NO_ANSWERS, open.ask(NO_ANSWERS))).toEqual(NO_ANSWERS)
  })
})

describe('in words', () => {
  const words = (cells: readonly string[], one: PasteTarget): AskedInWords => {
    const { ask } = on(
      cells.map((cell) => [cell]),
      one,
    )
    return inWords(first(ask(NO_ANSWERS)).doubt, nameOf, 'tr')
  }

  it('a day is asked for by the days it may be', () => {
    expect(words(['12.08.2026', '12.13.2026'], DAY)).toEqual({
      title: 'DAY: 12.08.2026 hangi gün?',
      choices: [
        { id: 'day', label: '12 Ağustos 2026', help: 'Önce gün. Sütunda buna uymayan hücre var.' },
        {
          id: 'month',
          label: '8 Aralık 2026',
          help: 'Önce ay. Sütundaki öteki hücreler böyle okunuyor.',
        },
        { id: 'skip', label: 'Bu sütunu yazma', help: 'Öteki sütunlar okunur.' },
      ],
    })
  })

  it('a year of two digits shows the whole years', () => {
    const { choices } = words(['12.08.24', '01.02.19'], DAY)
    expect(choices[0]).toEqual({
      ...{ id: 'day', label: '12 Ağustos 2024' },
      help: 'Önce gün. Yıllar 2019 ile 2024 arasında.',
    })
  })

  it('a number is shown without thousands: they are what is asked about', () => {
    const { title, choices } = words(['1.250'], target('girth', 'Girth', { type: 'number' }))
    expect(title).toBe('GIRTH: 1.250 hangi sayı?')
    expect(choices.map(({ id, label, help }) => [id, label, help])).toEqual([
      ['.', '1,25', 'Ondalık işareti nokta.'],
      [',', '1250', 'Ondalık işareti virgül.'],
      ['skip', 'Bu sütunu yazma', 'Öteki sütunlar okunur.'],
    ])
  })

  it('a share says what 0,25 and 1 would be', () => {
    expect(words(['0,1', '0,25', '1'], SHARE).choices.map(({ label }) => label)).toEqual([
      ...['%10; %100', '%0,1; %1', 'Bu sütunu yazma'],
    ])
    expect(words(['10', '1'], SHARE).choices.map(({ label }) => label)).toEqual([
      ...['%100', '%1', 'Bu sütunu yazma'],
    ])
  })

  it('an empty part of the number asks why, and never offers to leave the column out', () => {
    const cells = [
      ['F1', 'P1', '1'],
      ['F1', '', '2'],
    ]
    const { doubt } = first(on(cells, FOREST, PLOT, TREE).ask(NO_ANSWERS))
    const { title, choices } = inWords(doubt, nameOf, 'tr')
    expect(title).toBe('PLOT: 1 satırda boş. Neden?')
    expect(choices.map(({ label }) => label)).toEqual([
      ...['Birleştirilmiş hücre', 'Bu satırlarda yok', 'Bu satırları yazma'],
    ])
  })
})

describe('how it was read', () => {
  const told = (
    cells: readonly (readonly string[])[],
    targets: readonly PasteTarget[],
    notInSheet: readonly string[] = [],
  ): readonly string[] => {
    const { ask } = on(cells, ...targets)
    return howRead(ask(withMarked(NO_ANSWERS, ask(NO_ANSWERS))), notInSheet, nameOf, 'tr')
  }

  it('is said of a column nobody was asked about, with the cell that told it', () => {
    expect(told([['12.8.2026'], ['15/8/2026']], [DAY])).toEqual([
      'DAY: önce gün. 1 hücreden anlaşıldı: 15/8/2026, 2. satır.',
    ])
  })

  it('is said of an answer, of cells that contradict each other and of a missing part', () => {
    expect(told([['12.13.2026']], [DAY])).toEqual(['DAY: önce ay.'])
    expect(told([['13.12.2026'], ['12.13.2026']], [DAY], ['plot'])).toEqual([
      'PLOT: Excel’de yok',
      'DAY: sütunda iki ayrı yazılış var; yalnız tek türlü okunabilen hücreler okundu.',
    ])
  })

  const answered = (
    cells: readonly string[],
    one: PasteTarget,
    choice: string,
    locale: 'tr' | 'en' = 'tr',
  ): readonly string[] => {
    const { ask } = on(
      cells.map((cell) => [cell]),
      one,
    )
    const answers = withChoice(NO_ANSWERS, first(ask(NO_ANSWERS)), choice)
    return howRead(ask(answers), [], nameOf, locale)
  }

  it('is said of percentages as they were answered, not the other way round', () => {
    const cells = ['0,1', '0,25']
    expect(answered(cells, SHARE, 'share')).toEqual(['SHARE: 0,25 yazan yer %25.'])
    expect(answered(cells, SHARE, 'written')).toEqual(['SHARE: 0,25 yazan yer %0,25.'])
    expect(answered(cells, SHARE, 'share', 'en')).toEqual(['SHARE: where it says 0.25 it is 25%.'])
  })

  it('is said of the decimal sign as it was answered, not the other way round', () => {
    const girth = target('girth', 'Girth', { type: 'number' })
    expect(answered(['1.250'], girth, ',')).toEqual(['GIRTH: ondalık işareti virgül.'])
    expect(answered(['1.250'], girth, '.')).toEqual(['GIRTH: ondalık işareti nokta.'])
    expect(answered(['1.250'], girth, '.', 'en')).toEqual(['GIRTH: decimals after a point.'])
  })

  it('is not said of a column that can be read in one way only', () => {
    expect(told([['2026-12-08']], [DAY])).toEqual([])
  })
})
