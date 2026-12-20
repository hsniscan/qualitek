// The committed files under src/generated/ must be what the generator makes from schema/*.json today.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseJson } from '../json/parse.ts'
import type { JsonObject } from '../json/value.ts'
import { GENERATED_FILES, generateSources } from './generate.ts'
import { pascal, schemaToTypes } from './schema-to-ts.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..', '..', '..', '..')
const read = (p: string): string => readFileSync(p, 'utf8').replace(/\r\n/g, '\n')
const json = (p: string): JsonObject => parseJson(read(p)) as JsonObject

describe('generated files', () => {
  it('are not stale (run `pnpm codegen:definition` after a schema change)', async () => {
    const sources = await generateSources(
      {
        definitionSchema: json(join(ROOT, 'schema', 'definition.schema.json')),
        packageSchema: json(join(ROOT, 'schema', 'package.schema.json')),
      },
      json(join(ROOT, '.prettierrc.json')),
    )
    for (const name of GENERATED_FILES) {
      expect(read(join(HERE, '..', 'generated', name)), name).toBe(sources[name])
    }
  })
})

describe('schemaToTypes', () => {
  it('maps the shapes it knows', () => {
    const out = schemaToTypes({
      rootName: 'Root',
      header: '',
      schema: {
        type: 'object',
        required: ['a'],
        properties: {
          a: { type: 'string', description: 'A */ b' },
          b: { enum: ['x', 1] },
          c: { type: ['string', 'null'] },
        },
        additionalProperties: false,
        $defs: {
          list_of: { type: 'array', items: { $ref: '#/$defs/one' } },
          one: { oneOf: [{ type: 'integer' }, { const: true }] },
          map: { type: 'object', additionalProperties: { type: 'boolean' } },
          mixed: { properties: { k: {} }, additionalProperties: { type: 'number' } },
          deep: { $ref: '#/$defs/mixed/properties/k' },
          empty_closed: { type: 'object', additionalProperties: false },
          open: { type: 'object' },
          plain: {
            allOf: [
              { $ref: '#/$defs/map' },
              { if: { required: ['x'] }, then: { required: ['y'] } },
            ],
          },
          tagged: {
            properties: { kind: { enum: ['p', 'q', 'r'] } },
            allOf: [
              { if: { properties: { kind: { const: 'p' } } }, then: { $ref: '#/$defs/map' } },
            ],
          },
          nothing: false,
          anything: true,
        },
      },
    })
    expect(out).toContain('/** A *\\/ b */')
    expect(out).toContain('readonly "a": string')
    expect(out).toContain('readonly "b"?: "x" | 1')
    expect(out).toContain('export type ListOf = readonly One[]')
    expect(out).toContain('export type One = number | true')
    expect(out).toContain('export type Map = Readonly<Record<string, boolean>>')
    expect(out).toContain('export type EmptyClosed = Readonly<Record<string, never>>')
    expect(out).toContain('export type Open = Readonly<Record<string, unknown>>')
    expect(out).toContain('export type Deep = unknown')
    expect(out).toContain(
      '(Map & { readonly kind: "p" }) | { readonly kind: "q" | "r"; readonly [key: string]: unknown }',
    )
    expect(out).toContain('export type Nothing = never')
    expect(out).toContain('export type Anything = unknown')
    expect(pascal('field_rollup')).toBe('FieldRollup')
  })

  it('rejects references to unknown documents', () => {
    expect(() =>
      schemaToTypes({ rootName: 'R', header: '', schema: { $ref: 'other.json#/$defs/x' } }),
    ).toThrow("unexpected external reference 'other.json#/$defs/x'")
  })
})
