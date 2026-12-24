import type { Page } from '@playwright/test'

// A made-up part of a worksheet as Excel copies it: tabs between the cells, two signs at the end of a row. All names
// are made up (rule 9).

export type Cells = readonly (readonly string[])[]

const copied = (rows: Cells): string => rows.map((cells) => `${cells.join('\t')}\r\n`).join('')

/** Copies and pastes with the keys, as a person does. A browser without a window has a clipboard of its own. */
export async function pasteCells(page: Page, rows: Cells): Promise<void> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.evaluate((text) => navigator.clipboard.writeText(text), copied(rows))
  await page.keyboard.press('Control+V')
}

const padded = (n: number, digits: number): string => String(n).padStart(digits, '0')

export const WELD_HEADINGS = [
  ...['ISO NO', 'Spool', 'JOINT NO', 'Weld type', 'DIA', 'Weld date', 'WPS', 'ROOT 1', 'CAP 1'],
  ...['Fit-up date', 'Wall thickness', 'Shop / field', 'HEAT 1', 'HEAT 2', 'ITEM 1', 'NOI no'],
  ...['NOI date', 'ROOT 2', 'Area', 'Line'],
]
/** Where the names say nothing the person does. */
export const WELD_CHOICES: Readonly<Record<string, string>> = {
  ...{ 'ISO NO': 'Isometric', 'JOINT NO': 'Weld no', DIA: 'Diameter (in)' },
  ...{ 'ROOT 1': 'Root, Welder 1', 'ROOT 2': 'Root, Welder 2', 'CAP 1': 'Cap, Welder 1' },
  ...{ 'HEAT 1': 'Side 1, Heat no', 'HEAT 2': 'Side 2, Heat no', 'ITEM 1': 'Side 1, Item code' },
}

/** Rows of twenty cells, with days the American way: month first. */
export const weldRows = (count: number): Cells =>
  Array.from({ length: count }, (_, i) => {
    const day = padded((i % 28) + 1, 2)
    return [
      ...[`ISO-${padded(2001 + Math.floor(i / 10), 5)}`, `SP-0${String((i % 2) + 1)}`],
      ...[`W${padded((i % 10) + 1, 2)}`, i % 3 === 0 ? 'FW' : 'BW', '6"', `12/${day}/2026`],
      ...['WPS-01', 'K-014', 'K-022', `11/${day}/2026`, '7.11', 'Shop', `H-${String(i)}`],
      ...['H-9000', 'E-1', `N-${String(i)}`, `11/${day}/2026`, 'K-031', 'Area 01', 'L-100'],
    ]
  })
