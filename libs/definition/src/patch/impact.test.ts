// Impact summary: derived from the op paths and the before/after definitions, sorted and deterministic.
import { describe, expect, it } from 'vitest'
import type { JsonObject } from '../json/value.ts'
import { summarizeImpact } from './impact.ts'
import { applyOps } from './ops.ts'
import type { PatchOp } from './types.ts'

const BEFORE: JsonObject = {
  project: { name: 'x', settings: { a: 1 } },
  views: { v1: { columns: ['a'] }, v2: { columns: [] } },
  rules: [{ id: 'r1', on: ['create'] }],
}

function impact(...ops: PatchOp[]): ReturnType<typeof summarizeImpact> {
  const r = applyOps(BEFORE, ops)
  if (!r.ok) throw new Error(JSON.stringify(r.errors))
  return summarizeImpact(BEFORE, r.value, ops)
}

describe('summarizeImpact', () => {
  it('reports nested changes under the owning top-level part with sorted unique paths', () => {
    expect(
      impact(
        { op: 'add', path: '/views/v1/columns/-', value: 'b' },
        { op: 'add', path: '/views/v1/columns/-', value: 'c', before: 'a' },
        { op: 'add', path: '/views/v1/columns/-', value: 'd' },
      ).parts,
    ).toEqual([{ part: 'views', id: 'v1', change: 'changed', paths: ['/views/v1/columns/-'] }])
  })

  it('uses the element id for an append to an id list', () => {
    expect(impact({ op: 'add', path: '/rules/-', value: { id: 'r2' } }).parts).toEqual([
      { part: 'rules', id: 'r2', change: 'added', paths: ['/rules/-'] },
    ])
  })

  it('reports a section that is not a collection with an empty id', () => {
    expect(impact({ op: 'replace', path: '/project/settings/a', value: 2 }).parts).toEqual([
      { part: 'project', id: '', change: 'changed', paths: ['/project/settings/a'] },
    ])
  })

  it('reports a whole-section op with an empty id', () => {
    const r = impact({ op: 'replace', path: '/rules', value: [] })
    expect(r.parts).toEqual([{ part: 'rules', id: '', change: 'changed', paths: ['/rules'] }])
  })

  it('leaves out a part added then removed, and a replace with the same value', () => {
    const r = impact(
      { op: 'add', path: '/views/v3', value: {} },
      { op: 'remove', path: '/views/v3' },
      { op: 'replace', path: '/views/v2/columns', value: [] },
    )
    expect(r).toEqual({
      parts: [],
      counts: { added: 0, changed: 0, removed: 0 },
      approvalRemoved: [],
    })
  })

  it('sorts by part then id and counts each change kind', () => {
    const r = impact(
      { op: 'remove', path: '/views/v2' },
      { op: 'add', path: '/views/a0', value: {} },
      { op: 'replace', path: '/rules/r1/on', value: ['update'] },
    )
    expect(r.parts.map((p) => `${p.part}/${p.id}:${p.change}`)).toEqual([
      'rules/r1:changed',
      'views/a0:added',
      'views/v2:removed',
    ])
    expect(r.counts).toEqual({ added: 1, changed: 1, removed: 1 })
  })

  it('reports a renamed list element as the old id removed and the new id added', () => {
    const r = impact({ op: 'replace', path: '/rules/r1/id', value: 'r9' })
    expect(r.parts).toEqual([
      { part: 'rules', id: 'r1', change: 'removed', paths: ['/rules/r1/id'] },
      { part: 'rules', id: 'r9', change: 'added', paths: ['/rules/r1/id'] },
    ])
    expect(r.counts).toEqual({ added: 1, changed: 0, removed: 1 })
  })
})
