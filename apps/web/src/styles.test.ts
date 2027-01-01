import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseCss } from './test/css.ts'

// Decision 0015, section 6. WCAG 1.4.3: text needs 4.5:1; WCAG 1.4.11: the edge of a form control
// and the focus ring need 3:1 against what is around them.
// Read from disk: Vitest hands CSS imports to tests as empty strings.
const here = dirname(fileURLToPath(import.meta.url))
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '')
const read = (name: string): string => withoutComments(readFileSync(join(here, name), 'utf8'))

const tokens = read('styles.css')
const sheets: ReadonlyMap<string, string> = new Map(
  [
    'shell.css',
    ...readdirSync(join(here, 'styles'))
      .filter((name) => name.endsWith('.css'))
      .map((name) => `styles/${name}`),
  ].map((name) => [name, read(name)]),
)
const css = [...sheets.values()].join('\n')
const rules = parseCss(css)

/** What a property is set to by every rule with exactly this selector, in order. */
const values = (selector: string, property: string, media: string | null = null): string[] =>
  rules
    .filter((item) => item.selectors.includes(selector) && item.media === media)
    .flatMap((item) => item.declarations.get(property) ?? [])

// The table of decision 0015, section 1, by the variable each value has here.
const PALETTE: Readonly<Record<string, string>> = {
  'color-frame': '#16223E',
  'color-frame-active': '#2A3E68',
  'color-frame-text': '#FFFFFF',
  'color-frame-text-2': '#C2CCE2',
  'color-frame-text-3': '#9DAAC8',
  'color-frame-border': '#6F80A8',
  'color-frame-accent': '#F2BC57',
  'color-page': '#FBFCFE',
  'color-surface': '#FFFFFF',
  'color-subtle': '#F5F7FB',
  'color-text': '#141E33',
  'color-text-2': '#535F78',
  'color-border': '#E3E7F0',
  'color-border-strong': '#7C87A0',
  'color-accent': '#2A52BE',
  'color-accent-hover': '#2347A6',
  'color-accent-subtle': '#E8EDFB',
  'color-selected': '#EDF2FF',
  'color-accent-bg': '#D9E4FD',
  'color-ok': '#17603C',
  'color-ok-bg': '#DFF3E8',
  'color-pending': '#764600',
  'color-pending-bg': '#FFEECB',
  'color-error': '#A3242B',
  'color-error-bg': '#FCE4E4',
  'color-neutral': '#4B566E',
  'color-neutral-bg': '#ECEEF4',
}

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(tokens)
  if (match?.[1] === undefined) throw new Error(`no token --${name}`)
  return match[1]
}

function luminance(hex: string): number {
  const value = Number.parseInt(hex.slice(1), 16)
  const channel = (c: number): number => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return (
    0.2126 * channel(value >> 16) +
    0.7152 * channel((value >> 8) & 255) +
    0.0722 * channel(value & 255)
  )
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

/** Every block whose selector list ends with this selector, joined. */
const rule = (selector: string): string =>
  [...css.matchAll(new RegExp(`${selector.replace(/[.[\]()*:]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))]
    .map((match) => match[1] ?? '')
    .join('\n')

/** What stands inside every "@media (…)" block with this condition, up to its own closing brace. */
function media(condition: string): string {
  const blocks: string[] = []
  const opening = `@media (${condition}) {`
  for (let at = css.indexOf(opening); at >= 0; at = css.indexOf(opening, at + 1)) {
    let depth = 1
    let end = at + opening.length
    while (depth > 0 && end < css.length) {
      if (css[end] === '{') depth += 1
      if (css[end] === '}') depth -= 1
      end += 1
    }
    blocks.push(css.slice(at + opening.length, end - 1))
  }
  return blocks.join('\n')
}

describe('colour tokens', () => {
  it('computes the WCAG ratio correctly', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
  })

  it('are exactly the table of decision 0015', () => {
    const found = [...tokens.matchAll(/--(color-[\w-]+):\s*(#[0-9a-f]+)/gi)].map(
      (match) => [match[1] ?? '', (match[2] ?? '').toUpperCase()] as const,
    )
    expect(found.length).toBe(Object.keys(PALETTE).length)
    expect(Object.fromEntries(found)).toEqual(PALETTE)

    const decision = readFileSync(
      join(here, '../../../docs/kararlar/0015-arayuz-gorunumu.md'),
      'utf8',
    )
    const section = decision.slice(decision.indexOf('### 1. '), decision.indexOf('### 2. '))
    const table = section.split('\n').filter((line) => line.startsWith('|'))
    const written = new Set(table.join('\n').match(/#[0-9A-F]{6}/g))
    expect([...new Set(Object.values(PALETTE))].sort()).toEqual([...written].sort())
  })

  it('gives form control edges at least 3:1 on the surface and on the subtle background', () => {
    const strong = token('color-border-strong')
    expect(contrast(strong, token('color-surface'))).toBeGreaterThanOrEqual(3)
    expect(contrast(strong, token('color-subtle'))).toBeGreaterThanOrEqual(3)
  })

  it('draws inputs and secondary buttons with the strong border', () => {
    expect(rule('.input-row input')).toContain('var(--color-border-strong)')
    expect(rule('.button-secondary')).toContain('var(--color-border-strong)')
    expect(values('.pick', 'border')).toEqual(['1px solid var(--color-frame-border)'])
  })

  it('gives status labels at least 4.5:1 on their own background (text, WCAG 1.4.3)', () => {
    for (const [text, background] of [
      ['color-pending', 'color-pending-bg'],
      ['color-neutral', 'color-neutral-bg'],
      ['color-ok', 'color-ok-bg'],
      ['color-error', 'color-error-bg'],
      ['color-text-2', 'color-subtle'],
    ] as const) {
      expect(contrast(token(text), token(background)), text).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each([
    // The frame.
    ['color-frame-text', 'color-frame'],
    ['color-frame-text-2', 'color-frame'],
    ['color-frame-text-3', 'color-frame'],
    ['color-frame-text', 'color-frame-active'],
    ['color-frame-text-2', 'color-frame-active'],
    ['color-frame', 'color-frame-accent'],
    // The page: text and links on everything they can stand on.
    ...[
      'color-page',
      'color-surface',
      'color-subtle',
      'color-selected',
      'color-pending-bg',
    ].flatMap((background) => [
      ['color-text', background] as const,
      ['color-text-2', background] as const,
      ['color-accent', background] as const,
    ]),
    ['color-accent', 'color-accent-subtle'],
    ['color-text', 'color-accent-subtle'],
    ['color-surface', 'color-accent'],
    ['color-surface', 'color-accent-hover'],
    // Messages without their own background: field errors, the system status.
    ['color-error', 'color-surface'],
    ['color-error', 'color-page'],
    ['color-error', 'color-pending-bg'],
    ['color-ok', 'color-surface'],
    ['color-pending', 'color-surface'],
  ] as const)('gives the text %s at least 4.5:1 on %s', (text, background) => {
    expect(contrast(token(text), token(background))).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    // Edges of inputs and buttons.
    ['color-border-strong', 'color-surface'],
    ['color-border-strong', 'color-page'],
    ['color-border-strong', 'color-subtle'],
    ['color-border-strong', 'color-pending-bg'],
    ['color-error', 'color-surface'],
    ['color-frame-border', 'color-frame'],
    // The focus ring: blue on the page, mustard in the frame.
    ['color-accent', 'color-page'],
    ['color-accent', 'color-surface'],
    ['color-accent', 'color-subtle'],
    ['color-accent', 'color-selected'],
    ['color-accent', 'color-pending-bg'],
    ['color-frame-accent', 'color-frame'],
    ['color-frame-accent', 'color-frame-active'],
  ] as const)('gives the edge, ring or icon %s at least 3:1 on %s', (edge, background) => {
    expect(contrast(token(edge), token(background))).toBeGreaterThanOrEqual(3)
  })

  it('keeps every colour in the tokens: no other sheet names one', () => {
    for (const [name, text] of sheets) {
      expect(text.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/gi), name).toBeNull()
    }
  })

  // Names too ("grey"): whatever a colour property holds is a variable, a keyword without a
  // colour of its own, or in high contrast mode a system colour.
  it('sets every colour from a variable', () => {
    const SYSTEM = /^(?:CanvasText|Canvas|LinkText|Highlight|ButtonBorder)$/
    const PLAIN = /^(?:var\(--(?:color|focus-color|line)[\w-]*\)|transparent|currentcolor|inherit)$/
    const MIX = /color-mix\(in srgb, var\(--color-frame\) \d+%, transparent\)/g
    // The parts of a shorthand that are not a colour.
    const SHAPE = /^(?:-?[\d.]+(?:px|%)?|solid|calc\(.*\))$/
    const isColour =
      /(?:^|-)color$|^(?:background|border(?:-(?:top|right|bottom|left))?|outline|box-shadow|fill|stroke)$/
    let checked = 0
    for (const { selectors, media, declarations } of rules) {
      for (const [property, list] of declarations) {
        if (!isColour.test(property)) continue
        for (const value of list) {
          for (const part of value.replace(MIX, '').trim().split(/\s+/).filter(Boolean)) {
            checked += 1
            const ok =
              PLAIN.test(part) ||
              SHAPE.test(part) ||
              (media?.includes('forced-colors') === true && SYSTEM.test(part))
            expect(ok, `${selectors.join(', ')} { ${property}: ${value} }`).toBe(true)
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50)
  })

  it('keeps the word on a button that deletes a record readable, also while it takes no press', () => {
    const [button, held] = ['.button-primary.button-danger', "[aria-disabled='true']"]
    expect(values(button, 'background')).toEqual(['var(--color-error)'])
    const opacity = Number(values(`${button}${held}`, 'opacity')[0])
    const over = (at: number): string => {
      const channel = Number.parseInt(token('color-error').slice(at, at + 2), 16)
      return Math.round(channel * opacity + 255 * (1 - opacity))
        .toString(16)
        .padStart(2, '0')
    }
    const pale = `#${[1, 3, 5].map(over).join('')}`
    for (const red of [token('color-error'), pale])
      expect(contrast(token('color-surface'), red)).toBeGreaterThanOrEqual(4.5)
  })

  // The pairs above say which colours may stand on which; these say who wears them.
  it.each([
    ['.muted', 'color', 'color-text-2'],
    ['.field-hint', 'color', 'color-text-2'],
    ['.field-error', 'color', 'color-error'],
    ['a', 'color', 'color-accent'],
    ['body', 'color', 'color-text'],
    ['.frame', 'color', 'color-frame-text'],
    ['.brand', 'color', 'color-frame-text'],
    ['.menu-item', 'color', 'color-frame-text-2'],
    ['.menu-item[aria-current]', 'color', 'color-frame-text'],
    ['.menu-item[aria-current]', 'background', 'color-frame-active'],
    ['.menu-item:hover', 'background', 'color-frame-active'],
    ['.locale-switch button', 'color', 'color-frame-text-2'],
    ['.locale-switch button:hover', 'background', 'color-frame-active'],
    ['.menu-group', 'color', 'color-frame-text-3'],
    ['.menu-note', 'color', 'color-frame-text-2'],
    ['.bar', 'color', 'color-frame-text'],
    ['.pick', 'color', 'color-frame-text'],
    ['.pick-small', 'color', 'color-frame-text-2'],
    ['.popover', 'background', 'color-surface'],
    ['.popover-item', 'color', 'color-text'],
    ['.popover-item[aria-current]', 'color', 'color-accent'],
    ['.popover-item[aria-current]', 'background', 'color-selected'],
    ['.tab > a', 'color', 'color-text-2'],
    ['.tab > a[aria-current]', 'color', 'color-accent'],
    ['.archived-strip', 'color', 'color-neutral'],
    ['.archived-strip', 'background', 'color-neutral-bg'],
    ['.strip', 'color', 'color-frame-text'],
    ['.project-detail', 'color', 'color-text-2'],
    ['.page-note', 'color', 'color-text-2'],
    ['.button-frame', 'color', 'color-frame-text'],
    ['.button-frame', 'border-color', 'color-frame-border'],
    ['.button-frame:hover', 'background', 'color-frame-active'],
    ['.button-primary', 'color', 'color-surface'],
    ['.button-primary', 'background', 'color-accent'],
    ['.button-primary:hover', 'background', 'color-accent-hover'],
    ['.button-secondary:hover', 'background', 'color-subtle'],
    ['body', 'background', 'color-frame'],
    ['.content', 'background', 'color-page'],
    ['.auth-card', 'background', 'color-surface'],
    ['.card', 'background', 'color-surface'],
    ['.card-strip > .card-header', 'background', 'color-subtle'],
    ['.card-note', 'color', 'color-text-2'],
    ['.link-row:hover', 'background', 'color-subtle'],
    ['.link-row-name', 'color', 'color-text'],
    ['.link-row-cells', 'color', 'color-text-2'],
    ['.item-row-detail', 'color', 'color-text-2'],
    ['.info-list dt', 'color', 'color-text-2'],
    ['.info-missing', 'color', 'color-text-2'],
    ['.icon-tile-accent', 'color', 'color-accent'],
    ['.icon-tile-accent', 'background', 'color-accent-subtle'],
    ['.icon-tile-pending', 'color', 'color-pending'],
    ['.icon-tile-pending', 'background', 'color-pending-bg'],
    ['.package-option:has(input:checked)', 'background', 'color-selected'],
    ['.package-info', 'color', 'color-text-2'],
    ['.warning', 'color', 'color-pending'],
  ] as const)('gives %s the %s %s', (selector, property, variable) => {
    expect(values(selector, property).at(-1)).toBe(`var(--${variable})`)
  })

  it.each(['ok', 'pending', 'error', 'neutral'] as const)(
    'has a status label in tone %s',
    (tone) => {
      expect(values(`.tag-${tone}`, 'color')).toEqual([`var(--color-${tone})`])
      expect(values(`.tag-${tone}`, 'background')).toEqual([`var(--color-${tone}-bg)`])
    },
  )

  it('has a blue label, for what is neither good nor bad', () => {
    expect(values('.tag-accent', 'color')).toEqual(['var(--color-accent)'])
    expect(values('.tag-accent', 'background')).toEqual(['var(--color-accent-bg)'])
    expect(contrast(token('color-accent'), token('color-accent-bg'))).toBeGreaterThanOrEqual(4.5)
  })
})

describe('layout the browser alone can show, held to its rules', () => {
  const WIDE = '@media (width >= 900px)'

  it('keeps sign-out on screen at every width', () => {
    const buttons = rules.filter(({ selectors }) =>
      selectors.some((selector) => /\.button-frame\b|\.account(?![\w-])/.test(selector)),
    )
    expect(buttons.length).toBeGreaterThan(3)
    for (const { selectors, declarations } of buttons) {
      const name = selectors.join(', ')
      expect(declarations.get('display') ?? [], name).not.toContain('none')
      expect(declarations.has('visibility'), name).toBe(false)
    }
  })

  it('moves the menu to the side at 900 pixels, together with the narrow sizes', () => {
    expect(values('.app-shell', 'grid-template-columns', WIDE)).toEqual([
      'var(--menu-width) minmax(0, 1fr)',
    ])
    expect(tokens).toMatch(/@media \(width < 900px\)/)
    const widths = new Set(css.match(/@media \(width >= \d+px\)/g))
    expect([...widths]).toEqual([WIDE])
  })

  it('scrolls the modules alone, in a low window the whole menu, and keeps a failed sign-out in view', () => {
    expect(values('.menu-modules', 'overflow-y')).toEqual(['auto'])
    const LOW = '@media (height < 640px)'
    for (const whole of ['.frame', '.menu-panel']) {
      expect(values(whole, 'overflow-y', LOW), whole).toEqual(['auto'])
    }
    expect(values('.menu-modules', 'overflow', LOW)).toEqual(['visible'])
    expect(values('.content > .alert:first-child', 'position', WIDE)).toEqual(['sticky'])
  })

  // A phone may cut the list exactly between two lines: nothing else would say that there is more.
  it('fades the last line of a menu that goes on below, where the browser can tell', () => {
    const CAN = '@supports (animation-timeline: scroll())'
    expect(values('.menu-modules', 'animation', CAN)).toEqual(['more-below linear both'])
    expect(values('.menu-modules', 'animation-timeline', CAN)).toEqual(['scroll(self)'])
    // The focus is brought above the part that fades.
    expect(values('.menu-modules', 'scroll-padding-bottom', CAN)).toEqual(['28px'])
    expect(css).toMatch(/@keyframes more-below \{[^@]*100% \{\s*mask-image: none;/)
  })

  it('cuts long names and emails instead of widening the frame', () => {
    for (const selector of [
      '.account-name',
      '.menu-item-name',
      '.pick-name',
      '.pick-small',
      '.strip-name',
    ]) {
      expect(values(selector, 'overflow'), selector).toEqual(['hidden'])
      expect(values(selector, 'text-overflow'), selector).toEqual(['ellipsis'])
    }
    // Without this a flex child would not become narrower than its text.
    for (const selector of ['.account-name', '.menu-item-name', '.pick-text', '.strip-name']) {
      expect(values(selector, 'min-width'), selector).toEqual(['0'])
    }
  })

  it('gives a module the height of the drawings with a mouse, and of a finger everywhere else', () => {
    expect(tokens).toMatch(/:root \{[^}]*--module-item-height: 34px/)
    expect(tokens).toMatch(/@media \(pointer: coarse\) \{[^}]*--module-item-height: 44px/)
    expect(values('.menu-item', 'min-height')).toEqual(['var(--module-item-height)'])
    expect(values('.menu-panel', '--module-item-height')).toEqual(['var(--menu-item-height)'])
  })

  // The circle beside it is for the eye only: without its text the person would have no name here.
  it('leaves the names of the strip to screen readers where they do not fit', () => {
    for (const [selector, width] of [
      ['.strip-name', '900px'],
      ['.strip .brand-name', '360px'],
    ] as const) {
      const media = `@media (width < ${width})`
      expect(values(selector, 'clip-path', media), selector).toEqual(['inset(50%)'])
      expect(values(selector, 'display', media), selector).toEqual([])
    }
  })

  it('stops pages to read at the reading width, in the middle where there is no menu', () => {
    expect(values(':where(.content > *)', 'max-width')).toEqual(['var(--reading-width)'])
    expect(values('.selection-page', 'margin')).toEqual(['0 auto'])
    expect(values('.selection-page > .form-page', 'margin')).toEqual(['0 auto'])
  })

  it('stacks a project of an account before its columns leave the name no room', () => {
    const WIDE_CARD = '@container (width >= 760px)'
    expect(values('.account-project', 'grid-template-columns', WIDE_CARD)).toHaveLength(1)
    expect(values('.account-project', 'grid-template-columns')).toEqual(['minmax(0, 1fr) auto'])
  })

  it('gives the links of the account page and of the note the height of a finger', () => {
    expect(values('.account-project-name', 'position')).toEqual(['relative'])
    expect(values('.account-project-name::after', 'inset')).toEqual(['calc(-1 * var(--space-3)) 0'])
    expect(values('.page-note a', 'position')).toEqual(['relative'])
    expect(values('.page-note a::after', 'inset')).toEqual(['calc(-1 * var(--space-4)) 0'])
    expect(values('.button-quiet', 'min-height')).toEqual(['var(--control-height)'])
  })

  it('makes a whole row, and a whole package card, one thing to press', () => {
    for (const [box, cover] of [
      ['.link-row', '.link-row-name::after'],
      ['.package-option', '.package-option .choice-option::after'],
    ] as const) {
      expect(values(box, 'position'), box).toEqual(['relative'])
      expect(values(cover, 'position'), cover).toEqual(['absolute'])
      expect(values(cover, 'inset'), cover).toEqual(['0'])
    }
    expect(values('.link-row', 'min-height')).toEqual(['60px'])
  })

  it('gives the links that stand alone the height of a button', () => {
    for (const selector of ['.back-link a', '.form-actions > a', '.empty-state > a']) {
      expect(values(selector, 'min-height'), selector).toEqual(['var(--control-height)'])
    }
  })

  it('keeps yellow to labels and small signs: no card is filled with it', () => {
    const filled = rules.filter(({ declarations }) =>
      ['background', 'background-color'].some((property) =>
        declarations.get(property)?.some((value) => value.includes('--color-pending-bg')),
      ),
    )
    expect(filled.flatMap(({ selectors }) => selectors).sort()).toEqual([
      // what is done for everybody, and what cannot be undone then: as the owner approved it (decision 0031)
      '.columns-all',
      // sample data on every page of the demo project: as the owner approved it (decision 0026, section 5)
      '.demo-banner',
      '.design-note',
      // a number no record has, and the ones it may have been meant to be: as the owner approved it (decision 0024, 10)
      '.form-alike',
      '.grid-cell.is-asks',
      ".grid-cell.is-asks[tabindex='0']",
      // a value that is to be looked at, in the table and on the card: as the owner approved it (decision 0034, section 9)
      '.grid-cell.is-doubtful',
      // a cell that waits for the connection (decision 0024, section 4)
      '.grid-cell.is-waiting',
      ".grid-cell.is-waiting[tabindex='0']",
      '.icon-tile-pending',
      '.record-card .mark.is-doubt',
      // the same question on the page of a phone (10.14)
      '.row-field.is-asks .row-field-line',
      // rules that cannot be put to so many records at once: as the owner approved it (decision 0030)
      '.standing.is-warning',
      '.tag-pending',
    ])
  })

  it('leaves a marked cell its colour where the person cannot write it', () => {
    const locked = ".grid-cell.is-locked:not([tabindex='0'], .is-misfit, .is-doubtful)"
    expect(values(locked, 'background-color')).toEqual(['var(--color-subtle)'])
    const grey = rules
      .filter(({ declarations }) => declarations.has('background-color'))
      .flatMap(({ selectors }) => selectors)
      .filter((one) => one.includes('.is-locked'))
    expect(grey).toHaveLength(2)
    for (const one of grey) expect(one).toMatch(/\.is-misfit, \.is-doubtful\)$/u)
  })

  it('gives a shadow only to what opens over the page', () => {
    const shadowed = rules.filter(({ declarations }) => declarations.has('box-shadow'))
    expect(shadowed.flatMap(({ selectors }) => selectors)).toEqual([
      '.row-menu',
      '.cell-popup',
      '.dialog',
      '.popover',
      // The approved picture has it: it lies over the end of the page, beside the table.
      '.record-card:not(.is-full)',
    ])
  })

  it('never asks for the thin weight', () => {
    expect(tokens).toMatch(/--weight-body: 500/)
    expect(values('body', 'font')[0]).toMatch(/^var\(--weight-body\)/)
    const weights = rules
      .filter(({ selectors }) => !selectors.includes('@font-face'))
      .flatMap(({ declarations }) => declarations.get('font-weight') ?? [])
    expect(weights.length).toBeGreaterThan(5)
    for (const weight of weights) expect(weight).toMatch(/^var\(--weight-(?:body|semibold|bold)\)$/)
    // The stand-in has a face, with its own measures, for every weight in use.
    const faces = rules.filter(
      ({ selectors, declarations }) =>
        selectors.includes('@font-face') &&
        declarations.get('font-family')?.[0] === "'Manrope Fallback'",
    )
    expect(faces.flatMap((face) => face.declarations.get('font-weight') ?? [])).toEqual([
      '500',
      '600',
      '700',
    ])
  })
})

describe('focus', () => {
  it('draws the ring as an outline in the colour of the place it is in', () => {
    expect(rule(':focus-visible')).toContain('outline: 3px solid var(--focus-color)')
    expect(tokens).toContain('--focus-color: var(--color-accent)')
    expect(rule('.auth-card')).toContain('--focus-color: var(--color-accent)')
    for (const place of ['.frame', '.menu-panel[open]', '.bar']) {
      expect(values(place, '--focus-color'), place).toEqual(['var(--color-frame-accent)'])
    }
    expect(values('.popover', '--focus-color')).toEqual(['var(--color-accent)'])
    expect(rule('.strip')).toContain('--focus-color: var(--color-frame-accent)')
    expect(rule('.auth-page')).toContain('--focus-color: var(--color-frame-accent)')
  })

  it('is never taken away', () => {
    // but once: where the frame around a number and its unit draws it instead
    const framed = '.form-number input:focus-visible'
    expect(rules.filter(({ selectors }) => selectors.includes(framed))).toHaveLength(1)
    expect(values('.form-number:has(input:focus-visible)', 'outline')).toEqual([
      '2px solid var(--focus-color)',
    ])
    const others = rules.filter(({ selectors }) => selectors.join() !== framed)
    const taken = others.filter(({ declarations }) =>
      ['outline', 'outline-style', 'outline-width'].some((name) =>
        (declarations.get(name) ?? []).some((value) => /^(?:none|0)\b/.test(value)),
      ),
    )
    expect(taken.flatMap(({ selectors }) => selectors)).toEqual([])
    expect(tokens).not.toMatch(/outline(?:-style|-width)?:\s*(?:none|0)\b/)
    for (const { selectors, declarations } of others) {
      const colours = [
        ...(declarations.get('outline-color') ?? []),
        ...(declarations.get('outline') ?? []).map((value) => value.split(' ').at(-1) ?? ''),
      ]
      for (const colour of colours) {
        expect(colour, selectors.join(', ')).toMatch(/^(?:var\(--focus-color\)|Highlight)$/)
      }
    }
  })
})

describe('settings of the person', () => {
  it('turns transitions off when less motion is asked for', () => {
    const block = media('prefers-reduced-motion: reduce')
    expect(block).toMatch(/\*,\s*\*::before,\s*\*::after\s*\{/)
    expect(block).toContain('transition: none !important')
    expect(block).toContain('animation: none !important')
  })

  it('keeps edges and the current choice visible in high contrast mode', () => {
    const block = media('forced-colors: active')
    expect(block).toMatch(/\.content \{\s*border: 1px solid CanvasText/)
    expect(block).toMatch(/\.menu-item\[aria-current\] \{\s*border-color: Highlight/)
    expect(block).toMatch(
      /\.locale-switch button\[aria-pressed='true'\] \{\s*border-color: Highlight/,
    )
    // Backgrounds go in this mode; these transparent edges are drawn instead.
    for (const selector of ['.tag', '.avatar', '.menu-item']) {
      expect(rule(selector), selector).toContain('border: 1px solid transparent')
    }
  })

  it('gives touch screens taller controls', () => {
    expect(tokens).toMatch(/@media \(pointer: coarse\) \{\s*:root \{\s*--control-height: 44px/)
  })

  // Measured in a browser: "1 15/16" was cut to "1 1" beside its unit, and four long names left the
  // fields of a small phone no room at all.
  it('gives a number the room its unit leaves, and the sentence of the form no more than its share', () => {
    expect(values('.form-number input', 'flex')).toEqual(['1'])
    expect(values('.form-unit', 'flex')).toEqual(['none'])
    expect(values('.form-unit', 'position')).toEqual([])
    expect(values('.form-block:has(.form-range)', 'grid-column', '@media (width < 732px)')).toEqual(
      ['1 / -1'],
    )
    expect(values('.form-end', 'display', '@media (width < 360px)')).toEqual(['block'])
    expect(values('.form-reads', 'max-height')).toEqual(['min(30dvh, 200px)'])
    expect(values('.form-reads', 'overflow-y')).toEqual(['auto'])
    // What goes on below is cut between two lines as well.
    const CAN = '@supports (animation-timeline: scroll())'
    expect(values('.form-reads', 'animation', CAN)).toEqual(['more-below linear both'])
    expect(values('.form-reads', 'animation-timeline', CAN)).toEqual(['scroll(self)'])
  })

  // What it looks like is tried in a browser (bench/grid/run.ts); this keeps the two rules from
  // being tidied away (decision 0021, section 2).
  it('keeps six rows of a record table in a low window, and lets the page go on under it', () => {
    const scroller = read('styles/grid.css').split('.grid-scroller {')[1]?.split('}')[0]
    expect(scroller).toMatch(/min-height: calc\(var\(--grid-head\) \+ 6 \* var\(--grid-row\)/)
    expect(scroller).toContain('overscroll-behavior-x: contain')
    expect(scroller).not.toMatch(/overscroll-behavior(?:-y)?:/)
    // The table pushes the page longer where it does not fit; a box around it that may be shorter
    // than what is in it would lay the table over the line under it.
    for (const box of ['.app-shell:has(.grid-panel)', '.app-shell:has(.grid-panel) .content']) {
      expect(
        rules.some(({ selectors }) => selectors.includes(box)),
        box,
      ).toBe(true)
    }
    const around = [
      ...['.app-shell:has(.grid-panel)', '.app-shell:has(.grid-panel) .content'],
      ...['.content:has(> .grid-panel)', '.grid-panel', '.grid-frame'],
    ]
    const limits = rules
      .filter(({ selectors }) => selectors.some((selector) => around.includes(selector)))
      .flatMap(({ declarations }) =>
        [...declarations].map(([name, value]) => `${name}: ${value.join(' ')}`),
      )
      .filter((line) => /^(?:height|max-height|overflow)|^min-height: 0/.test(line))
    expect(limits).toEqual([])
  })

  // The owner of the project, 23 December 2026: everything written in the table is centred.
  it('centres what is written in a record table, numbers too', () => {
    for (const box of ['.grid-cell', '.grid-heading']) {
      expect(values(box, 'text-align'), box).toEqual(['center'])
    }
    for (const box of ['.grid-heading', '.grid-band']) {
      expect(values(box, 'justify-content'), box).toEqual(['center'])
    }
    const aligned = rules
      .filter(({ selectors }) => selectors.some((selector) => selector.includes('.grid-')))
      .flatMap(({ declarations }) => declarations.get('text-align') ?? [])
    expect(new Set(aligned)).toEqual(new Set(['center']))
  })

  it('puts a message over the rows on a ground of its own', () => {
    expect(values('.grid-message', 'background')).toEqual(['var(--color-surface)'])
  })
})
