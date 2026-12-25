import { expect } from 'vitest'
import { all, cellAt, click, press } from '../test-support.tsx'
import { openGroups, PLANTING, type Grouped } from './test-groups.tsx'
import { placeOf, settle, typeInto, type Woods, type WoodsOptions } from './test-table.tsx'

// Rows that are typed under the list of the made-up trees, key by key.

export const TOTAL = 30
export const NAMES = ['Ağaç no', 'Tür', 'Boy', 'Bölge', 'Parsel'] as const
export const open = (options: WoodsOptions = {}): Promise<Grouped> =>
  openGroups({ view: PLANTING, total: TOTAL, ...options })
export const button = (name: string): HTMLButtonElement | undefined =>
  all('button').find((one) => one.textContent.trim() === name) as HTMLButtonElement | undefined
export const add = (): void => {
  const found = button('Yeni Ağaç')
  if (found === undefined) throw new Error('no button')
  click(found)
}
export const at = (row: number, name: string): HTMLElement => cellAt(TOTAL + row, placeOf(name))
export const says = (row: number, name: string): string => at(row, name).textContent.trim()
export const news = (): number => all('.grid-row.is-new').length
export const type = (value: string): void => {
  press(value.slice(0, 1))
  if (value.length > 1) typeInto(value)
}
export const typeAt = (row: number, name: string, value: string): void => {
  click(at(row, name))
  type(value)
}
export const values = ({ opened }: Woods): readonly object[] => opened.map((one) => one.values)
export const lines = (): readonly string[] => {
  const problems = document.querySelector<HTMLElement>('.write-problems')
  if (problems?.getAttribute('aria-expanded') === 'false') click(problems)
  return all('.problem-line').map((one) => one.textContent)
}
export const pressIn = (line: number, name: string): void => {
  const found = [...(all('.problem-line')[line]?.querySelectorAll('button') ?? [])].find(
    (one) => one.textContent === name,
  )
  if (found === undefined) throw new Error(`no button ${name}`)
  click(found)
}
/** The first tree, whole: B-1, P-1, W07, 8 m, oak. */
export async function first(woods: Woods): Promise<void> {
  add()
  typeInto('W07')
  press('Tab')
  typeAt(0, 'Tür', 'Meşe')
  press('Tab')
  typeAt(0, 'Boy', '8')
  press('Tab')
  typeAt(0, 'Bölge', 'B-1')
  press('Tab')
  typeInto('P-1')
  press('Escape')
  typeAt(0, 'Parsel', 'P-1')
  press('Tab')
  press('Escape')
  await settle()
  expect(woods.opened).toHaveLength(0)
}
