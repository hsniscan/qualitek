import { describe, expect, expectTypeOf, it } from 'vitest'
import type { z } from 'zod/mini'
import * as engine from '../../../../libs/engine/src/index.ts'
import { messages } from '../messages.ts'
import { SERVER_ERROR_CODES } from './contract.ts'
import type { TableView } from './views-client.ts'
import {
  chunkSchema,
  compareSchema,
  IMPORT_CODES,
  IMPORT_ROW_CODES,
  importRunSchema,
  mappingDocumentSchema,
  savedMappingSchema,
  opensSchema,
  undoCheckSchema,
  undoSchema,
} from './imports-schema.ts'

// The engine writes the answers of an upload, the page reads them with schemas of its own (decision 0034, its contract):
// a field that is added, renamed or left out on one side only does not compile here.

/** As the page has it once it is read: nothing readonly, and the codes of a field and of what is skipped any text. */
type Read<T> = T extends readonly (infer E)[]
  ? Read<E>[]
  : T extends object
    ? { -readonly [K in keyof T]: Read<T[K]> }
    : T
type AnyCode<T> = T extends { path: string; code: string }
  ? Omit<T, 'code'> & { code: string }
  : T extends { whole: boolean; code: string }
    ? Omit<T, 'code'> & { code: string }
    : T
type Loose<T> = T extends (infer E)[]
  ? Loose<E>[]
  : T extends object
    ? AnyCode<{ [K in keyof T]: Loose<T[K]> }>
    : T
type Answer<T> = Loose<Read<T>>

describe('the contract of an upload', () => {
  it('has the same answers in the engine and in the page', () => {
    expectTypeOf<z.infer<typeof importRunSchema>>().branded.toEqualTypeOf<
      Answer<engine.ImportRunView>
    >()
    expectTypeOf<z.infer<typeof undoCheckSchema>>().branded.toEqualTypeOf<
      Answer<engine.UndoCheckResponse>
    >()
    expectTypeOf<z.infer<typeof chunkSchema>>().branded.toEqualTypeOf<
      Answer<engine.ChunkResponse>
    >()
    expectTypeOf<z.infer<typeof undoSchema>>().branded.toEqualTypeOf<Answer<engine.UndoResponse>>()
    expectTypeOf<z.infer<typeof compareSchema>>().branded.toEqualTypeOf<
      Answer<engine.CompareResponse>
    >()
    // Which records an entry opens is in the answer of the table (its contract, §9).
    expectTypeOf<NonNullable<TableView['imports']>['entries']>().branded.toEqualTypeOf<
      Read<NonNullable<engine.ViewDefinition['imports']>['entries']>
    >()
    expectTypeOf<z.infer<typeof opensSchema>>().toEqualTypeOf<Read<engine.OpensResponse>>()
    expectTypeOf<z.infer<typeof savedMappingSchema>>().branded.toEqualTypeOf<
      Read<engine.MappingView>
    >()
    expectTypeOf<z.infer<typeof mappingDocumentSchema>>().branded.toEqualTypeOf<
      Read<engine.MappingDocument>
    >()
  })

  it('reads what the engine may say', () => {
    const run: engine.ImportRunView = {
      ...{ id: 'r', type: 'thing', status: 'writing', isStale: false, lastPart: 1, nextUndo: 1 },
      ...{
        planned: 3,
        opened: 1,
        changed: 0,
        refused: 1,
        texts: 1,
        fileName: null,
        fileHash: null,
      },
      ...{ canResume: true, canUndo: true },
    }
    const chunk: engine.ChunkResponse = {
      ...{ part: 1, replayed: false, written: [{ id: 'a', version: 1 }], unchanged: [] },
      refused: [
        { id: 'b', row: 7, code: 'no_create', fields: [{ path: 'day', code: 'required' }] },
      ],
      ...{ kept: [{ id: 'a', row: 2, path: 'day' }], proposed: 0, run },
    }
    const undone: engine.UndoResponse = {
      ...{ part: 1, replayed: true, reverted: 0, partiesLeft: 2, run },
      skipped: [
        { type: 'thing', id: 'a', code: 'changed', whole: false, fields: [{ path: 'day' }] },
      ],
    }
    const compared = { row: 2, links: { box: 'x' }, texts: {}, many: [], kept: [], doubts: [] }
    const found = { ...compared, id: 'a', version: 2, key: 'A-1', party: 'p' }
    const cell = {
      path: 'day',
      now: null,
      next: { text: 'K' },
      wasEmpty: true,
      changedSince: false,
    }
    const compare: engine.CompareResponse = {
      rows: [
        { ...compared, is: 'new', similar: [] },
        { ...compared, is: 'binned', key: 'A-2', party: null },
        { ...found, is: 'same' },
        {
          ...found,
          is: 'differs',
          formerKey: null,
          cells: [{ ...cell, approval: null }],
          locked: [],
        },
        { ...compared, is: 'refused', code: 'closed', fields: [] },
      ],
    }
    const mapping: engine.MappingDocument = {
      ...{ form: 1, header_rows: 2 },
      columns: [
        {
          ...{ group: 'North', name: 'Day', nth: 0, left: 'Box', left_gap: 1 },
          ...{ right: null, right_gap: null, path: 'day', place: null, origin: 'person' },
        },
      ],
      values: [{ path: 'box', text: 'B', to: 'x', origin: 'person' }],
      answers: [{ path: 'day', question: 'q', seen: 's', answer: 'a', origin: 'suggested' }],
      fixes: [
        { moves: [{ from: 'a', to: 'b' }], choices: ['b'], answer: 'move', origin: 'person' },
      ],
    }
    expect(mappingDocumentSchema.parse(mapping)).toEqual(mapping)
    const view: engine.MappingView = {
      ...{ id: 'm', name: 'list.xlsx', sheetName: null, headerHash: 'h' },
      ...{ usedAt: '2027-01-01T00:00:00.000Z', version: 1, document: mapping },
    }
    expect(savedMappingSchema.parse(view)).toEqual(view)
    const opens: engine.OpensResponse = {
      types: [{ type: 'box', canOpen: false, roles: [{ tr: 'A', en: 'B' }] }],
      opens: [
        {
          ...{ id: 'a', similar: [{ id: 'b', key: 'B-1' }], like: ['c'] },
          ...{ required: ['day'], code: null },
        },
      ],
    }
    expect(opensSchema.parse(opens)).toEqual(opens)
    expect(importRunSchema.parse(run)).toEqual(run)
    expect(chunkSchema.parse(chunk)).toEqual(chunk)
    expect(undoSchema.parse(undone)).toEqual(undone)
    expect(compareSchema.parse(compare)).toEqual(compare)
    const checked: engine.UndoCheckResponse = { ok: true, next: null, changedSince: 0 }
    expect(undoCheckSchema.parse(checked)).toEqual(checked)
  })

  it('has the same codes, and words for each of them in both languages', () => {
    expect(IMPORT_CODES).toEqual(engine.IMPORT_CODES)
    expect(SERVER_ERROR_CODES).toEqual(expect.arrayContaining([...IMPORT_CODES]))
    expect(IMPORT_ROW_CODES).toEqual(expect.arrayContaining([...engine.IMPORT_ONLY_CODES]))
    expectTypeOf<(typeof IMPORT_ROW_CODES)[number]>().toEqualTypeOf<engine.ImportRowCode>()
    for (const code of IMPORT_ROW_CODES)
      for (const words of [messages.tr, messages.en])
        expect(words[`import_row_${code}`]).toMatch(/\S/u)
  })

  it('goes from one state to another only as it is written', () => {
    const { mayMove, RUN_MOVES } = engine
    expect(mayMove('writing', 'stopped') && mayMove('stopped', 'undoing')).toBe(true)
    expect(mayMove('stopped', 'writing') || mayMove('undoing', 'writing')).toBe(false)
    expect(RUN_MOVES.undone).toEqual([])
  })
})
