// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { build, type Rolldown } from 'vite'
import { beforeAll, describe, expect, it } from 'vitest'
import { cardTr } from './card/messages-card.ts'
import { historyTr } from './grid/history/messages-history.ts'
import { pasteTr } from './grid/paste/messages-paste.ts'
import { writeTr } from './grid/write/messages-write.ts'
import { messages } from './messages.ts'
import { binTr } from './record-acts/messages-bin.ts'
import { deleteTr } from './record-acts/messages-delete.ts'
import { designTr } from './table-design/messages-design.ts'

// The production build in memory: what a browser would be handed (decision 0015, sections 2 and 6).

const MAX_FONT_BYTES = 60 * 1024

let files: ReadonlyMap<string, string | Uint8Array>

const text = (name: string): string => {
  const content = files.get(name)
  if (content === undefined) throw new Error(`${name} is not in the build`)
  return typeof content === 'string' ? content : new TextDecoder().decode(content)
}
const named = (pattern: RegExp): string[] => [...files.keys()].filter((name) => pattern.test(name))
const styles = (): string =>
  named(/\.css$/)
    .map(text)
    .join('\n')

beforeAll(async () => {
  const result = (await build({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    build: { write: false },
  })) as Rolldown.RolldownOutput
  files = new Map(
    result.output.map((item) => [item.fileName, item.type === 'chunk' ? item.code : item.source]),
  )
}, 60_000)

describe('production build', () => {
  it('carries the Latin and Latin Extended font files only, under 60 KB together', () => {
    const fonts = named(/\.(?:woff2?|ttf|otf|eot)$/)
    expect(fonts.map((name) => name.replace(/^.*\/|-[\w-]{8}\.woff2$/g, '')).sort()).toEqual([
      'manrope-latin-ext-wght-normal',
      'manrope-latin-wght-normal',
    ])
    const bytes = fonts.reduce((sum, name) => sum + (files.get(name)?.length ?? 0), 0)
    expect(bytes).toBeGreaterThan(0)
    expect(bytes).toBeLessThanOrEqual(MAX_FONT_BYTES)
  })

  // They come with the table (decision 0024): nobody waits for them on the first page.
  it('loads neither what reads a cell nor the card, the history, the menu or the deletion of a row, nor the deleted ones or the change of a table, with the first page', () => {
    const first = [...text('index.html').matchAll(/(?:src|href)="\/([^"]+\.js)"/g)].map(
      (match) => match[1] ?? '',
    )
    expect(first.length).toBeGreaterThan(0)
    for (const name of first) expect(text(name), name).not.toContain(writeTr.dash_is_not_empty)
    for (const name of first) expect(text(name), name).not.toContain(cardTr.box_previous)
    for (const name of first) expect(text(name), name).not.toContain(historyTr.left_person)
    for (const name of first) expect(text(name), name).not.toContain(deleteTr.linked_hidden)
    for (const name of first) expect(text(name), name).not.toContain(binTr.target_deleted)
    for (const name of first) expect(text(name), name).not.toContain('row-menu-number')
    for (const name of first) expect(text(name), name).not.toContain(designTr.undo_until)
    const all = named(/\.js$/).map(text).join('\n')
    for (const said of [
      cardTr.box_previous,
      historyTr.left_person,
      deleteTr.linked_hidden,
      binTr.target_deleted,
      designTr.undo_until,
      'row-menu-number',
    ])
      expect(all).toContain(said)
  })

  // The button to paste is off the screen (decision 0027): its window is nowhere. What it reads and looks like the upload
  // of a file has as well (decision 0034), and that comes with its own window.
  it('leaves out the window to paste into, and what uploads a file from the first page', () => {
    const scripts = named(/\.js$/).map(text).join('\n')
    expect(scripts).not.toContain('paste-hints')
    expect(scripts).toContain('import-drop')
    expect(styles()).toContain('.import-drop')
    const first = [...text('index.html').matchAll(/(?:src|href)="\/([^"]+\.(?:js|css))"/g)].map(
      (match) => match[1] ?? '',
    )
    expect(first.some((name) => name.endsWith('.css'))).toBe(true)
    for (const name of first) {
      expect(text(name), name).not.toContain(pasteTr.box_steps)
      expect(text(name), name).not.toContain('import-drop')
      expect(text(name), name).not.toContain('.paste-mapping')
    }
  })

  it('shows the system font until Manrope arrives', () => {
    const faces = [...styles().matchAll(/@font-face\s*\{([^}]*)\}/g)].map((match) => match[1] ?? '')
    const downloaded = faces.filter((face) => face.includes('url('))
    const fallbacks = faces.filter((face) => face.includes('local('))
    expect(downloaded).toHaveLength(2)
    for (const face of downloaded) expect(face).toMatch(/font-display:\s*swap/)
    expect(fallbacks).toHaveLength(3)
    for (const face of fallbacks) {
      for (const metric of ['size-adjust', 'ascent-override', 'descent-override']) {
        expect(face).toContain(metric)
      }
    }
  })

  it('draws every letter of the interface with Manrope', () => {
    const ranges = [...styles().matchAll(/@font-face\s*\{([^}]*url\([^}]*)\}/g)].flatMap((match) =>
      [...(match[1] ?? '').matchAll(/U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/gi)].map((range) => {
        const from = (range[1] ?? '').replaceAll('?', '0')
        const to = range[2] ?? (range[1] ?? '').replaceAll('?', 'f')
        return [Number.parseInt(from, 16), Number.parseInt(to, 16)] as const
      }),
    )
    const texts = [...Object.values(messages.tr), ...Object.values(messages.en)].join('')
    const letters = new Set(`${texts}çğıöşüÇĞİÖŞÜ₺`)
    const missing = [...letters].filter((letter) => {
      const code = letter.codePointAt(0) ?? 0
      return !ranges.some(([from, to]) => code >= from && code <= to)
    })
    expect(missing).toEqual([])
  })

  it('sends the licence text along with the font', () => {
    const licence = text('licenses/manrope-OFL.txt')
    expect(licence).toContain('Copyright 2019 The Manrope Project Authors')
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1')
  })

  it('asks no other site for anything: every address in the page and the styles is its own', () => {
    const page = text('index.html')
    const addresses = [
      ...[...page.matchAll(/\b(?:src|href)="([^"]*)"/g)].map((match) => match[1] ?? ''),
      ...[...styles().matchAll(/url\(["']?([^"')]*)/g)].map((match) => match[1] ?? ''),
    ]
    expect(addresses.length).toBeGreaterThanOrEqual(4)
    for (const address of addresses) expect(address).toMatch(/^\/(?!\/)/)
    expect(styles()).not.toMatch(/@import|https?:/)
  })

  it('leaves the trial page of the record table out (apps/web/bench)', () => {
    expect(named(/\.html$/)).toEqual(['index.html'])
    const scripts = named(/\.js$/).map(text).join('\n')
    expect(scripts).toContain(messages.tr.app_running)
    expect(scripts).not.toContain('gridTrial')
  })
})
