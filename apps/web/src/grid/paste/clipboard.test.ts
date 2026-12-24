import { describe, expect, it } from 'vitest'
import { isBlankText, PASTE_LIMITS, readClipboard } from './clipboard.ts'
import { blockOf, copied, randomOf } from './test-sheet.ts'

describe('cells of a block', () => {
  it.each([
    ['rows that end as Windows does', 'a\tb\r\nc\td\r\n'],
    ['rows that end as others do', 'a\tb\nc\td\n'],
    ['no line end after the last row', 'a\tb\nc\td'],
    ['an old line end', 'a\tb\rc\td\r'],
    ['a sign nobody sees at the start', '\uFEFFa\tb\r\nc\td'],
  ])('%s', (_, text) => {
    expect(blockOf(text)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ])
  })

  it('takes a cell of several lines as one, with the marks inside it', () => {
    expect(blockOf('a\t"K-1\nK-2"\tb\r\nc\td\te\r\n')).toEqual([
      ['a', 'K-1\nK-2', 'b'],
      ['c', 'd', 'e'],
    ])
    expect(blockOf('a\t"say ""hi""\nthere"\r\nc\td\r\n')).toEqual([
      ['a', 'say "hi"\nthere'],
      ['c', 'd'],
    ])
    expect(blockOf('"x\ny"\tb\r\n1\t2')).toEqual([
      ['x\ny', 'b'],
      ['1', '2'],
    ])
  })

  it.each([
    [
      'six inches',
      '6"\t3/4"\r\n2"\t1"\r\n',
      [
        ['6"', '3/4"'],
        ['2"', '1"'],
      ],
    ],
    [
      'as above, side by side',
      'a\t"\t"\tb\r\nc\td\te\tf\r\n',
      [
        ['a', '"', '"', 'b'],
        ['c', 'd', 'e', 'f'],
      ],
    ],
    [
      'as above, at the end and at the start',
      'a\t"\r\n"\tb\r\n',
      [
        ['a', '"'],
        ['"', 'b'],
      ],
    ],
    [
      'a mark that is not closed',
      'a\t"b\r\nc\td\r\n',
      [
        ['a', '"b'],
        ['c', 'd'],
      ],
    ],
    [
      'a mark that closes a word only',
      '"A" kind\tb\r\nc\td\r\n',
      [
        ['"A" kind', 'b'],
        ['c', 'd'],
      ],
    ],
    [
      'a marked word on one line',
      '"A"\tb\r\nc\td\r\n',
      [
        ['"A"', 'b'],
        ['c', 'd'],
      ],
    ],
  ])('leaves marks as letters: %s', (_, text, cells) => {
    expect(blockOf(text)).toEqual(cells)
  })

  it('keeps empty rows inside and drops those at the end, with the columns nothing stands in', () => {
    expect(blockOf('a\tb\t\r\n\t\t\r\nc\t\t\r\n\t \u00a0\t\u200b\r\n\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['', ''],
      ['c', ''],
    ])
  })

  it.each(['', ' ', '\t\t\r\n', '\u00a0\t\u200b\r\n\t', '\r\n\r\n'])('%j is nothing', (text) => {
    expect(blockOf(text)).toBe('empty')
  })

  it('knows one cell, also of two lines, from a block', () => {
    expect(readClipboard('W01\r\n')).toEqual({ kind: 'one', text: 'W01' })
    expect(readClipboard('"K-1\nK-2"\r\n')).toEqual({ kind: 'one', text: 'K-1\nK-2' })
    // Two cells, the second of them empty.
    expect(readClipboard('W01\t\r\n')).toEqual({
      ...{ kind: 'block', rows: [['W01']], width: 1, copiedWidth: 2 },
    })
    expect(readClipboard('W01\r\n\r\n').kind).toBe('block')
  })
})

describe('what is not read', () => {
  it('has rows of different lengths', () => {
    expect(blockOf('a\tb\r\nc\r\n')).toBe('uneven_rows')
    expect(blockOf('a\tb\r\n\r\nc\td\r\n')).toBe('uneven_rows')
    // A tab inside a cell.
    expect(
      blockOf(
        copied([
          ['a', 'x\ty'],
          ['c', 'd'],
        ]),
      ),
    ).toBe('uneven_rows')
    expect(
      blockOf(
        copied([
          ['a', 'x\ty\nz'],
          ['c', 'd'],
        ]),
      ),
    ).toBe('uneven_rows')
  })

  it('may be two blocks: a sign for "as above" and six inches, or one cell of two lines', () => {
    expect(blockOf('a\t"\r\n6"\tb\r\n')).toBe('unclear_quotes')
    expect(blockOf('a\t"\r\n6"\t"\r\n8"\tb\r\n')).toBe('unclear_quotes')
    expect(blockOf('a\tb\t"\r\n6"\tc\td\r\ne\tf\t"\r\n2"\tg\th\r\n')).toBe('unclear_quotes')
    expect(blockOf('"\r\n6"\r\n')).toBe('unclear_quotes')
    expect(blockOf('"\r\nx\r\n"\r\n')).toBe('unclear_quotes')
    // Side by side the two could even hide in one block that looks right.
    expect(
      blockOf(
        copied([
          ['a', '"'],
          ['"\n"x', 'b'],
        ]),
      ),
    ).toBe('unclear_quotes')
    // A line end after the text is no doubt: people leave them there.
    expect(blockOf('a\t"6\n"\tb\r\n')).toEqual([['a', '6\n', 'b']])
  })

  it('has marks around a line end of Windows: a cell has the other one inside', () => {
    expect(blockOf('"x\r\ny"\r\n')).toBe('unclear_quotes')
    // Read as two rows of three it would even be even.
    expect(blockOf('I1\t"x\r\n6"\tB\r\nI3\t"x\r\n7"\tD\r\n')).toBe('unclear_quotes')
  })

  it('has rows that end as the lines of a cell do, and is a block in both ways', () => {
    expect(blockOf('"x\ny"\n')).toBe('unclear_quotes')
    expect(blockOf('I1\t"x\n6"\tB\nI3\t"x\n7"\tD\n')).toBe('unclear_quotes')
    // Only with the marks around it all rows are as long.
    expect(blockOf('a\t"x\ny"\tb\nc\td\te\n')).toEqual([
      ['a', 'x\ny', 'b'],
      ['c', 'd', 'e'],
    ])
  })

  it('is too much, and says how much it is', () => {
    const rows = (n: number, width = 2): string =>
      copied(Array.from({ length: n }, () => Array.from({ length: width }, () => 'x')))
    const most = PASTE_LIMITS.rows + PASTE_LIMITS.headingRows
    expect(readClipboard(rows(most)).kind).toBe('block')
    expect(readClipboard(rows(most + 1))).toEqual({
      kind: 'refused',
      code: 'too_many_rows',
      count: most + 1,
    })
    expect(readClipboard(rows(1, 501))).toEqual({
      kind: 'refused',
      code: 'too_many_columns',
      count: 501,
    })
    // Rows without anything are none.
    expect(readClipboard(rows(most) + '\t\r\n'.repeat(500)).kind).toBe('block')
  })

  it('is measured before it is read', () => {
    const text = 'x\t'.repeat(30_000_000)
    const start = performance.now()
    expect(readClipboard(text)).toEqual({ kind: 'refused', code: 'too_long', count: text.length })
    expect(performance.now() - start).toBeLessThan(50)
  })
})

describe('whole rows', () => {
  const SHEET = 16_384
  const wholeRow = (cells: readonly string[]): string =>
    cells.join('\t') + '\t'.repeat(SHEET - cells.length)

  it('are read without the thousands of empty cells at their end', () => {
    const rows = Array.from({ length: 1002 }, (_, i) => [`F${String(i)}`, '', 'x'])
    const text = rows.map(wholeRow).join('\r\n')
    const start = performance.now()
    const read = readClipboard(text)
    expect(performance.now() - start).toBeLessThan(1500)
    expect(read).toEqual({ kind: 'block', rows, width: 3, copiedWidth: SHEET })
  })

  it('are uneven where one has more', () => {
    expect(blockOf(`${wholeRow(['a'])}\r\n${wholeRow(['b'])}\t\r\n`)).toBe('uneven_rows')
  })

  it('are counted by what is in them', () => {
    const { characters } = PASTE_LIMITS
    expect(readClipboard(`${'x'.repeat(characters - 1)}${'\t'.repeat(9)}\n`).kind).toBe('block')
    expect(readClipboard('x'.repeat(characters + 1) + '\t'.repeat(9))).toEqual({
      ...{ kind: 'refused', code: 'too_long', count: characters + 1 },
    })
  })
})

describe('any block', () => {
  const CELLS = [
    ...['', '', ' ', '"', '6"', '3/4"', '"A" kind', '""', "''", 'W01', '#N/A', '-', '1,5'],
    ...['K-1\nK-2', 'a "b"\nc', '"\n"x', 'end\n', '\nstart', '6"\n8"', 'ş ğ\n\nİ', '\u00a0'],
  ]

  it('comes out as it was copied, or is not read', () => {
    const random = randomOf(27)
    let [read, refused] = [0, 0]
    for (let run = 0; run < 20_000; run += 1) {
      const [height, width] = [1 + random(5), 1 + random(5)]
      const cells = Array.from({ length: height }, () =>
        Array.from({ length: width }, () => CELLS[random(CELLS.length)] ?? ''),
      )
      const lineEnd = random(2) === 0 ? '\r\n' : '\n'
      const found = blockOf(copied(cells, lineEnd, random(2) === 0 ? lineEnd : ''))
      if (typeof found === 'string') {
        if (found !== 'empty') refused += 1
        else expect(cells.flat().every(isBlankText)).toBe(true)
        continue
      }
      read += 1
      const same = cells.map((row) => row.slice(0, found[0]?.length))
      expect(found, JSON.stringify(cells)).toEqual(same.slice(0, found.length))
      // What was dropped had nothing in it.
      expect(cells.slice(found.length).flat().every(isBlankText)).toBe(true)
      expect(cells.flatMap((row) => row.slice(found[0]?.length)).every(isBlankText)).toBe(true)
    }
    expect(read).toBeGreaterThan(11_000)
    expect(refused).toBeGreaterThan(0)
  })
})

describe('any block with marks that nobody closed', () => {
  const LINES = ['K1\nK2', '"\n"x', '6"\n8"']
  const CELLS = [
    ...['a', 'b', 'c', 'd', 'e', '', '"', '6"', '"6', '"x', 'b"', '"A"', '"p" q', '""'],
    ...LINES,
  ]

  /** How many of the blocks came out as others */
  function wrongOnes(lineEnd: string): { read: number; wrong: readonly (readonly string[])[] } {
    const random = randomOf(11)
    const wrong: (readonly string[])[] = []
    let read = 0
    for (let run = 0; run < 15_000; run += 1) {
      const [height, width] = [1 + random(4), 1 + random(4)]
      const cells = Array.from({ length: height }, () =>
        Array.from({ length: width }, () => CELLS[random(CELLS.length)] ?? ''),
      )
      const found = blockOf(copied(cells, lineEnd))
      if (typeof found === 'string') continue
      const used = found[0]?.length ?? 0
      const same = cells.slice(0, found.length).map((row) => row.slice(0, used))
      const rest = [...cells.slice(found.length).flat(), ...cells.flatMap((row) => row.slice(used))]
      if (JSON.stringify(found) === JSON.stringify(same) && rest.every(isBlankText)) read += 1
      else wrong.push(cells.flat())
    }
    return { read, wrong }
  }

  it('comes out as it was copied, or is not read, where rows end as Windows does', () => {
    const { read, wrong } = wrongOnes('\r\n')
    expect(wrong).toEqual([])
    expect(read).toBeGreaterThan(5000)
  })

  it('is wrong with the other line end only beside a real cell of several lines', () => {
    const { read, wrong } = wrongOnes('\n')
    expect(wrong.filter((cells) => !cells.some((cell) => LINES.includes(cell)))).toEqual([])
    // Known: such a cell keeps the marks around it, and two others are joined all the same.
    expect(wrong.length).toBeLessThan(read / 50)
    expect(read).toBeGreaterThan(5000)
  })
})

describe('time', () => {
  const timeOf = (text: string): number => {
    const start = performance.now()
    readClipboard(text)
    return performance.now() - start
  }

  it('grows with the text and no faster, whatever marks are in it', () => {
    const n = 300_000
    const long = 'x'.repeat(1000)
    for (const text of [
      '"\n'.repeat(n),
      '"x\n'.repeat(n),
      '"""x\n""x\n'.repeat(n / 3),
      '""\n'.repeat(n),
      `"${'""\n'.repeat(n)}`,
      `"${'\n'.repeat(n)}`,
      `"${' '.repeat(n)}\n`.repeat(3),
      `"${long}\n`.repeat(1000),
    ]) {
      expect(timeOf(text), text.slice(0, 12)).toBeLessThan(1500)
    }
  })
})
