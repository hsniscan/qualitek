// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { build, type Rolldown } from 'vite'
import { beforeAll, describe, expect, it } from 'vitest'
import { pasteTr } from './grid/paste/messages-paste.ts'
import { writeTr } from './grid/write/messages-write.ts'
import { messages } from './messages.ts'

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
  it('does not load what reads a cell with the first page', () => {
    const first = [...text('index.html').matchAll(/(?:src|href)="\/([^"]+\.js)"/g)].map(
      (match) => match[1] ?? '',
    )
    expect(first.length).toBeGreaterThan(0)
    for (const name of first) expect(text(name), name).not.toContain(writeTr.dash_is_not_empty)
    // nor what reads a worksheet (decision 0027), with its styles
    const all = named(/\.js$/).map(text).join('\n')
    expect(all).toContain(pasteTr.box_steps)
    for (const name of first) expect(text(name), name).not.toContain(pasteTr.box_steps)
    const sheets = [...text('index.html').matchAll(/href="\/([^"]+\.css)"/g)].map(
      (match) => match[1] ?? '',
    )
    expect(sheets.length).toBeGreaterThan(0)
    expect(styles()).toContain('.paste-mapping')
    for (const name of sheets) expect(text(name), name).not.toContain('.paste-mapping')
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
