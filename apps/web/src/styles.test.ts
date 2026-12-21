import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// WCAG 1.4.11: the edge of a form control needs 3:1 against what is around it.
// Read from disk: Vitest hands CSS imports to tests as empty strings.
const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'styles.css'), 'utf8')

function token(name: string): string {
  const match = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)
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

describe('colour tokens', () => {
  it('computes the WCAG ratio correctly', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
  })

  it('gives form control edges at least 3:1 on the surface and on the subtle background', () => {
    const strong = token('color-border-strong')
    expect(contrast(strong, token('color-surface'))).toBeGreaterThanOrEqual(3)
    expect(contrast(strong, token('color-subtle'))).toBeGreaterThanOrEqual(3)
  })

  it('draws inputs and secondary buttons with the strong border', () => {
    // Every block whose selector list ends with this selector, joined.
    const rule = (selector: string): string =>
      [...css.matchAll(new RegExp(`${selector.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))]
        .map((match) => match[1] ?? '')
        .join('\n')
    expect(rule('.input-row input')).toContain('var(--color-border-strong)')
    expect(rule('.button-secondary')).toContain('var(--color-border-strong)')
  })

  it('gives status labels at least 4.5:1 on their own background (text, WCAG 1.4.3)', () => {
    for (const [text, background] of [
      ['color-pending', 'color-pending-bg'],
      ['color-neutral', 'color-neutral-bg'],
      ['color-ok', 'color-ok-bg'],
      ['color-text-2', 'color-subtle'],
    ] as const) {
      expect(contrast(token(text), token(background)), text).toBeGreaterThanOrEqual(4.5)
    }
  })
})
