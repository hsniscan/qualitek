/**
 * Small JSON Schema → TypeScript type generator for the two Qualitek schemas (no dependency; see the İş 1 report
 * for why). Every `$defs` entry becomes an exported type; the root becomes `rootName`. The types describe the
 * shape (properties, required, enums, constants, unions, references, the field-type discriminated union). What
 * a type cannot say (patterns, sizes, `not`, conditional requirements) is left to schema validation, which is
 * the source of truth; such objects stay open (`[key: string]: unknown`) where the schema does not close them.
 */
import { pyStr } from '../json/py.ts'
import { has, isArray, isObject } from '../json/value.ts'
import type { JsonObject, JsonValue } from '../json/value.ts'

export interface TypeModule {
  readonly schema: JsonObject
  readonly rootName: string
  readonly header: string
  /** For a schema that references another document: file name → import path and the names to import. */
  readonly external?: {
    readonly file: string
    readonly importFrom: string
    readonly schema: JsonObject
  }
}

const SHAPE_KEYS = [
  'type',
  'properties',
  '$ref',
  'const',
  'enum',
  'oneOf',
  'anyOf',
  'allOf',
  'items',
]
const SIBLING_SHAPE_KEYS = [...SHAPE_KEYS, 'additionalProperties']

export function pascal(name: string): string {
  return name
    .split(/[_\-\s]+/)
    .filter((x) => x !== '')
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .join('')
}

function literal(v: JsonValue): string {
  return JSON.stringify(v)
}

/** A literal type covered by a broader member of the same union ('"a"' by 'string', '1' by 'number'). */
function covered(p: string, all: readonly string[]): boolean {
  return (
    (all.includes('string') && p.startsWith('"')) || (all.includes('number') && /^-?\d/.test(p))
  )
}

function union(parts: readonly string[]): string {
  const uniq = [...new Set(parts)].filter((p, _i, all) => !covered(p, all))
  if (uniq.includes('unknown')) return 'unknown'
  if (uniq.length === 0) return 'never'
  return uniq.length === 1 ? (uniq[0] as string) : uniq.map((p) => wrap(p)).join(' | ')
}

function intersect(parts: readonly string[]): string {
  const uniq = [...new Set(parts.filter((p) => p !== 'unknown'))]
  if (uniq.length === 0) return 'unknown'
  return uniq.length === 1 ? (uniq[0] as string) : uniq.map((p) => wrap(p)).join(' & ')
}

function wrap(t: string): string {
  return /^[\w.<>[\]'" ,]+$/.test(t) || t.startsWith('{') || t.startsWith('readonly (')
    ? t
    : `(${t})`
}

function doc(text: JsonValue | undefined): string {
  if (typeof text !== 'string') return ''
  return `/** ${text.replaceAll('*/', '*\\/')} */\n`
}

class Generator {
  readonly imports = new Set<string>()
  private readonly mod: TypeModule
  constructor(mod: TypeModule) {
    this.mod = mod
  }

  /** Type of a reference seen in document `file` ('' = the module's own schema). */
  ref(ref: string, file: string): string {
    const [refFile = '', pointer = ''] = ref.split('#')
    const target = refFile === '' ? file : refFile
    if (target !== '' && target !== this.mod.external?.file) {
      throw new Error(`unexpected external reference '${ref}'`)
    }
    const m = /^\/\$defs\/([^/]+)$/.exec(pointer)
    if (m === null) return this.type(resolvePointer(this.docOf(target), pointer), target)
    const name = pascal(m[1] ?? '')
    if (target !== '') this.imports.add(name)
    return name
  }

  /** A reference to a definition that is a plain string (its literals would be redundant beside it). */
  isStringRef(v: JsonValue, file: string): boolean {
    if (!isObject(v) || typeof v['$ref'] !== 'string') return false
    const [refFile = '', pointer = ''] = v['$ref'].split('#')
    const target = resolvePointer(this.docOf(refFile === '' ? file : refFile), pointer)
    return (
      isObject(target) &&
      target['type'] === 'string' &&
      !has(target, 'enum') &&
      !has(target, 'const')
    )
  }

  docOf(file: string): JsonObject {
    return file === '' ? this.mod.schema : (this.mod.external?.schema ?? {})
  }

  type(s: JsonValue | undefined, file = ''): string {
    if (s === undefined || s === true) return 'unknown'
    if (s === false) return 'never'
    if (!isObject(s)) return 'unknown'
    if (typeof s['$ref'] === 'string') return this.withSiblings(s, this.ref(s['$ref'], file), file)
    if (Object.hasOwn(s, 'const')) return literal(s['const'] as JsonValue)
    if (isArray(s['enum'])) return union(s['enum'].map(literal))
    const variants = s['oneOf'] ?? s['anyOf']
    if (isArray(variants) && variants.some(isShape)) {
      const types = variants.map((v) => this.type(v, file))
      const stringAlias = variants.some((v) => this.isStringRef(v, file))
      return union(stringAlias ? types.filter((t) => !t.startsWith('"')) : types)
    }
    if (isArray(s['allOf'])) return this.allOf(s, s['allOf'], file)
    return this.base(s, file)
  }

  withSiblings(s: JsonObject, refType: string, file: string): string {
    const rest = Object.fromEntries(Object.entries(s).filter(([k]) => k !== '$ref'))
    if (!SIBLING_SHAPE_KEYS.some((k) => Object.hasOwn(rest, k))) return refType
    return intersect([refType, this.base(rest, file)])
  }

  base(s: JsonObject, file: string): string {
    const t = s['type']
    if (isArray(t)) return union(t.map((x) => this.base({ ...s, type: x }, file)))
    if (t === 'string') return 'string'
    if (t === 'number' || t === 'integer') return 'number'
    if (t === 'boolean') return 'boolean'
    if (t === 'null') return 'null'
    if (t === 'array') return `readonly ${wrapArray(this.type(s['items'], file))}[]`
    if (t === 'object' || isObject(s['properties']) || Object.hasOwn(s, 'additionalProperties')) {
      return this.object(s, file)
    }
    return 'unknown'
  }

  object(s: JsonObject, file: string): string {
    const props = isObject(s['properties']) ? s['properties'] : {}
    const required = new Set(isArray(s['required']) ? s['required'].map(String) : [])
    const lines = Object.entries(props).map(([k, v]) => {
      const opt = required.has(k) ? '' : '?'
      return `${doc(isObject(v) ? v['description'] : undefined)}readonly ${JSON.stringify(k)}${opt}: ${this.type(v, file)}`
    })
    const ap = s['additionalProperties']
    const closed = ap === false || s['unevaluatedProperties'] === false
    if (isObject(ap)) {
      const index = `Readonly<Record<string, ${this.type(ap, file)}>>`
      return lines.length === 0 ? index : intersect([`{\n${lines.join('\n')}\n}`, index])
    }
    if (lines.length === 0)
      return closed ? 'Readonly<Record<string, never>>' : 'Readonly<Record<string, unknown>>'
    if (!closed) lines.push('readonly [key: string]: unknown')
    return `{\n${lines.join('\n')}\n}`
  }

  /** allOf: a discriminated union when every item is `if {P: const|enum} then X`, else an intersection. */
  allOf(s: JsonObject, items: readonly JsonValue[], file: string): string {
    const disc = discriminator(items)
    const rest = Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'allOf'))
    if (disc === undefined) {
      return intersect([
        this.base(rest, file),
        ...items.filter(isShape).map((i) => this.type(i, file)),
      ])
    }
    const all = enumOf(rest, disc)
    const covered = new Set<string>()
    const branches = items.map((item) => {
      const it = item as JsonObject
      const values = valuesOf(
        ((it['if'] as JsonObject)['properties'] as JsonObject)[disc] as JsonObject,
      )
      for (const v of values) covered.add(pyStr(v))
      return intersect([
        this.type(it['then'], file),
        `{ readonly ${disc}: ${union(values.map(literal))} }`,
      ])
    })
    const left = all.filter((v) => !covered.has(pyStr(v)))
    if (left.length > 0) {
      branches.push(
        `{ readonly ${disc}: ${union(left.map(literal))}; readonly [key: string]: unknown }`,
      )
    }
    return union(branches)
  }
}

function resolvePointer(doc: JsonObject, pointer: string): JsonValue {
  let cur: JsonValue = doc
  for (const token of pointer.split('/').slice(1)) {
    cur = isObject(cur) ? (cur[token] as JsonValue) : null
  }
  return cur
}

function wrapArray(t: string): string {
  return /^[\w.]+$/.test(t) ? t : `(${t})`
}

function isShape(v: JsonValue): boolean {
  return isObject(v) && SHAPE_KEYS.some((k) => Object.hasOwn(v, k))
}

function valuesOf(s: JsonObject): JsonValue[] {
  if (Object.hasOwn(s, 'const')) return [s['const'] as JsonValue]
  return isArray(s['enum']) ? [...s['enum']] : []
}

function enumOf(s: JsonObject, prop: string): JsonValue[] {
  const p = isObject(s['properties']) ? s['properties'][prop] : undefined
  return isObject(p) ? valuesOf(p) : []
}

function discriminator(items: readonly JsonValue[]): string | undefined {
  let found: string | undefined
  for (const item of items) {
    if (
      !isObject(item) ||
      !isObject(item['if']) ||
      !Object.hasOwn(item, 'then') ||
      Object.hasOwn(item, 'else')
    ) {
      return undefined
    }
    const props = item['if']['properties']
    const names = isObject(props) ? Object.keys(props) : []
    if (names.length !== 1 || (found !== undefined && names[0] !== found)) return undefined
    const p = (props as JsonObject)[names[0] as string]
    if (!isObject(p) || valuesOf(p).length === 0) return undefined
    found = names[0]
  }
  return found
}

/** TypeScript source (before formatting) for the schema's root and `$defs`. */
export function schemaToTypes(mod: TypeModule): string {
  const g = new Generator(mod)
  const defs = isObject(mod.schema['$defs']) ? mod.schema['$defs'] : {}
  const out: string[] = []
  const rootBody = g.type(
    Object.fromEntries(Object.entries(mod.schema).filter(([k]) => k !== '$defs')),
  )
  out.push(`${doc(mod.schema['description'])}export type ${mod.rootName} = ${rootBody}`)
  for (const [name, def] of Object.entries(defs)) {
    out.push(
      `${doc(isObject(def) ? def['description'] : undefined)}export type ${pascal(name)} = ${g.type(def)}`,
    )
  }
  const imports =
    g.imports.size > 0 && mod.external
      ? `import type { ${[...g.imports].sort().join(', ')} } from '${mod.external.importFrom}'\n\n`
      : ''
  return `${mod.header}\n${imports}${out.join('\n\n')}\n`
}
