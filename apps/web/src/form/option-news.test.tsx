import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useOptionNews } from './option-news.ts'
import type { Entry, FormField, FormOption } from './types.ts'

// What is said of an option that was chosen in an open window and has changed since (decision 0031, 6b-4).

const option = (id: string, name: string): FormOption => ({
  ...{ id, label: { tr: name, en: name }, active: true },
})
const NORTH = option('north', 'Kuzey')
const SOUTH = option('south', 'Güney')

let root: Root
let host: HTMLElement
beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => {
    root.unmount()
  })
  host.remove()
})
function Said({ options, entry }: { options: readonly FormOption[]; entry: Entry }): string {
  const field: FormField = {
    path: 'area',
    label: {},
    rule: { type: 'choice', required: false, options },
  }
  return useOptionNews(field, entry, 'tr') ?? ''
}
const said = (options: readonly FormOption[], ...entry: readonly string[]): string => {
  act(() => {
    root.render(<Said {...{ options, entry }} />)
  })
  return host.textContent
}

it('nothing is said of what is as it was, nor of what was not chosen', () => {
  expect(said([NORTH, SOUTH], 'north')).toBe('')
  expect(said([NORTH, option('south', 'Liman')], 'north')).toBe('')
})

it('one that has another name says both; chosen anew, it is what was read', () => {
  said([NORTH, SOUTH], 'north')
  const now = [option('north', 'Tank sahası'), SOUTH]
  expect(said(now, 'north')).toBe('Bu seçeneğin adı değişti: Kuzey → Tank sahası')
  expect(said(now, 'south')).toBe('')
  expect(said(now, 'north')).toBe('')
})

it('two names that were exchanged are both said', () => {
  said([NORTH, SOUTH], 'north', 'south')
  expect(said([option('north', 'Güney'), option('south', 'Kuzey')], 'north', 'south')).toBe(
    'Bu seçeneğin adı değişti: Kuzey → Güney Bu seçeneğin adı değişti: Güney → Kuzey',
  )
})

it('one that is not there any more was taken back', () => {
  said([NORTH, SOUTH], 'south')
  expect(said([NORTH], 'south')).toBe('Seçtiğiniz seçenek geri alındı.')
})
