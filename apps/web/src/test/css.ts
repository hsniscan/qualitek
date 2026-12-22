// A small reader for our own style sheets, so tests can ask what a rule says. It knows what these
// files use: rules, one level of @media or @container around them, @font-face, no nesting.

export interface CssRule {
  /** The condition around the rule as written ("@media (width >= 900px)"); null outside one. */
  readonly media: string | null
  readonly selectors: readonly string[]
  /** Every value a property is given, in order: a later one wins. */
  readonly declarations: ReadonlyMap<string, readonly string[]>
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Splits at a separator, but not inside brackets: ":is(a, b)" is one selector. */
function split(text: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === '(') depth += 1
    else if (text[at] === ')') depth -= 1
    else if (text[at] === separator && depth === 0) {
      parts.push(text.slice(from, at))
      from = at + 1
    }
  }
  return [...parts, text.slice(from)].map(oneLine).filter((part) => part !== '')
}

function declarationsOf(body: string): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, readonly string[]>()
  for (const declaration of split(body, ';')) {
    const colon = declaration.indexOf(':')
    const property = declaration.slice(0, colon).trim()
    found.set(property, [...(found.get(property) ?? []), declaration.slice(colon + 1).trim()])
  }
  return found
}

/** Where the block that opens at this brace ends. */
function closing(text: string, open: number): number {
  let depth = 0
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === '{') depth += 1
    if (text[at] === '}') depth -= 1
    if (depth === 0) return at
  }
  throw new Error('a block without an end')
}

/** The rules of a sheet without comments. */
export function parseCss(text: string, media: string | null = null): readonly CssRule[] {
  const rules: CssRule[] = []
  let at = 0
  for (let open = text.indexOf('{'); open >= 0; open = text.indexOf('{', at)) {
    const end = closing(text, open)
    // An @import before the block ends with a semicolon.
    const head = oneLine(text.slice(at, open).split(';').at(-1) ?? '')
    const body = text.slice(open + 1, end)
    if (/^@(?:media|container|supports)/.test(head)) rules.push(...parseCss(body, head))
    else rules.push({ media, selectors: split(head, ','), declarations: declarationsOf(body) })
    at = end + 1
  }
  return rules
}
