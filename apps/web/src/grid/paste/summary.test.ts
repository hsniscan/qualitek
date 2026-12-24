import { describe, expect, it } from 'vitest'
import { NO_ANSWERS, type Answers } from './answers.ts'
import type { PasteTarget } from './headings.ts'
import { continuedNumbers, stateOf, summaryOf, type Summary } from './summary.ts'
import { answersTo, FOREST, paste, PLOT, rowsOf, target, TREE } from './test-sheet.ts'

// What the preview counts, by hand (decision 0027, section 8).

const GIRTH = target('girth', 'Girth', { type: 'number' })
const DAY = target('day', 'Day', { type: 'date' })
const NOTE = target('note', 'Note')

type Cells = readonly (readonly string[])[]
function summed(
  cells: Cells,
  targets: readonly PasteTarget[],
  answers: Answers = NO_ANSWERS,
): Summary {
  const { rows, columns } = paste(cells, targets, answers)
  return summaryOf(rows, rowsOf(cells), columns)
}

describe('the counts', () => {
  const cells = [
    ['F1', '1', '12', '2026-12-08', ''],
    ['F1', '2', 'thick', '2027-01-05', 'dry'],
    ['', '3', '7', '#N/A', ''],
    ['', '', '', '', ''],
    ['F1', '#REF!', 'thick', '46361', 'x'],
    ['F1', '4', 'wide', '', ''],
  ]
  const targets = [FOREST, TREE, GIRTH, DAY, NOTE]
  const all = summed(cells, targets, answersTo(cells, targets, { empty_part: 'leave_rows' }))

  it('are of the rows with something in them', () => {
    expect(all.rows).toBe(5)
    expect(all.states).toEqual({ read: 1, partly: 2, left: 2 })
  })

  it('take filled and empty cells from the rows that can be written only', () => {
    // F1 1 12 day | F1 2 day dry | F1 4
    expect(all.filled).toBe(4 + 4 + 2)
    expect(all.empty).toBe(1 + 0 + 2)
    expect(all.wrong).toBe(6)
  })

  it('put the same thing in one column together, with the texts and the first row', () => {
    expect(all.problems).toEqual([
      { kind: 'row', code: 'key_part_left_out', count: 1, firstRow: 3 },
      { kind: 'row', code: 'key_part_problem', count: 1, firstRow: 5 },
      {
        ...{ kind: 'cell', path: 'girth', code: 'wrong_type', count: 3, firstRow: 2, others: 0 },
        texts: [
          { text: 'thick', count: 2 },
          { text: 'wide', count: 1 },
        ],
      },
      {
        ...{ kind: 'cell', path: 'day', code: 'formula_error', count: 1, firstRow: 3, others: 0 },
        texts: [{ text: '#N/A', count: 1 }],
      },
      {
        ...{ kind: 'cell', path: 'tree', code: 'formula_error', count: 1, firstRow: 5, others: 0 },
        texts: [{ text: '#REF!', count: 1 }],
      },
      {
        ...{ kind: 'cell', path: 'day', code: 'serial_day', count: 1, firstRow: 5, others: 0 },
        texts: [{ text: '46361', count: 1 }],
      },
    ])
  })

  it('say which columns the program was not asked about, and which days are still to come', () => {
    expect(all.notLookedUp).toEqual(['forest'])
    expect(all.ahead).toEqual({ day: 1 })
  })

  it('name four texts and count the rest', () => {
    const many = ['a', 'b', 'c', 'c', 'd', 'e', 'f'].map((text) => [text])
    const [group] = summed(many, [GIRTH]).problems
    expect(group).toMatchObject({ count: 7, others: 2 })
    expect(group?.kind === 'cell' && group.texts.map(({ text }) => text)).toEqual([
      ...['c', 'a', 'b', 'd'],
    ])
  })

  it('call a row by the worst that is in it', () => {
    const { rows } = paste(cells, targets, answersTo(cells, targets, { empty_part: 'leave_rows' }))
    expect(rows.map(stateOf)).toEqual(['read', 'partly', 'left', 'left', 'partly'])
  })
})

describe('a number that goes on from another one', () => {
  const continued = (...cells: Cells): unknown => {
    const { rows, columns } = paste(cells, [FOREST, PLOT, TREE], NO_ANSWERS)
    return continuedNumbers(rows, columns)
  }
  const tree = (no: string, plot = 'P1', forest = 'F1'): readonly string[] => [forest, plot, no]

  it.each(['W04R1', 'W04-R1', 'w04r1', 'W04 R1', 'W04A'])('%s goes on from W04', (no) => {
    expect(continued(tree('W04'), tree(no))).toEqual({ count: 1, number: no, of: 'W04' })
    // in any order
    expect(continued(tree(no), tree('W04'))).toMatchObject({ count: 1 })
  })

  it('is no number that is only longer', () => {
    expect(continued(tree('W1'), tree('W10'), tree('W11'))).toBeNull()
    expect(continued(tree('W04'), tree('W05'))).toBeNull()
  })

  it('is looked for among those with the same parts before it', () => {
    expect(continued(tree('W04'), tree('W04R1', 'P2'))).toBeNull()
    expect(continued(tree('W04'), tree('W04R1', 'P1', 'F2'))).toBeNull()
  })

  it('counts every one of them, and shows the first', () => {
    expect(continued(tree('W04'), tree('W04R1'), tree('W04R2'), tree('W05'))).toEqual({
      ...{ count: 2, number: 'W04R1', of: 'W04' },
    })
  })

  it('is the program told of nothing: without the first one in the block nothing is said', () => {
    expect(continued(tree('W04R1'))).toBeNull()
  })
})
