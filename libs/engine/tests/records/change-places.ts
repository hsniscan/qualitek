/** Every form a row of the history has (decision 0019 §5), and columns that are none of them. */
import { randomUUID } from 'node:crypto'
import type { ChangeColumns, ChangePlace } from '../../src/index.ts'

export interface Ids {
  readonly linkId: string
  readonly rowId: string
  readonly assignmentId: string
}

export const madeUpIds = (): Ids => ({
  linkId: randomUUID(),
  rowId: randomUUID(),
  assignmentId: randomUUID(),
})

const columns = (
  path: string,
  item: string | null = null,
  linkId: string | null = null,
): ChangeColumns => ({ path, item, linkId })

/** The table of the decision, row by row. */
export const places = ({
  linkId,
  rowId,
  assignmentId,
}: Ids): readonly (readonly [ChangePlace, ChangeColumns])[] => [
  [{ at: 'field', field: 'mark_no' }, columns('mark_no')],
  [{ at: 'ok', key: 'in_turn' }, columns('@ok.in_turn')],
  [{ at: 'ok', key: '$ahead.k1.share' }, columns('@ok.$ahead.k1.share')],
  [{ at: 'group', field: 'tests', groupItem: 'k1', part: 'share' }, columns('tests.share', 'k1')],
  [{ at: 'link', field: 'crew', linkId }, columns('crew', null, linkId)],
  [{ at: 'linkPart', field: 'crew', linkId, part: 'share' }, columns('crew.share', null, linkId)],
  [
    { at: 'groupLink', field: 'tests', groupItem: 'k1', part: 'paper', linkId },
    columns('tests.paper', 'k1', linkId),
  ],
  [{ at: 'row', field: 'readings', rowId }, columns('readings', rowId)],
  [{ at: 'cell', field: 'readings', rowId, part: 'share' }, columns('readings.share', rowId)],
  [{ at: 'created' }, columns('@created')],
  [{ at: 'deleted' }, columns('@deleted')],
  [{ at: 'assignment', assignmentId }, columns('@assigned_party', assignmentId)],
]

/** Of each: what is wrong with it. */
export const noPlaces = ({ linkId }: Ids): readonly (readonly [string, ChangeColumns])[] => [
  ['no path', columns('')],
  ['a capital', columns('Mark_no')],
  ['a Turkish letter', columns('açı')],
  ['a figure first', columns('1st')],
  ['a line end', columns('mark_no\n')],
  ['white space', columns('mark no')],
  ['nothing after the dot', columns('tests.', 'k1')],
  ['nothing before the dot', columns('.share', 'k1')],
  ['three parts', columns('tests.k1.share', 'k1')],
  ['the place of a list', columns('crew[0]', null, linkId)],
  ['an unknown mark', columns('@moved')],
  ['a mark with a part', columns('@created.at')],
]

/** The path is one, but not with these beside it. */
export const wrongColumns = ({
  linkId,
  rowId,
}: Ids): readonly (readonly [string, ChangeColumns])[] => [
  ['a field of a group without its item', columns('tests.share')],
  ['a group item beside a field alone', columns('mark_no', 'k1')],
  ['a link and an item without a part', columns('crew', 'k1', linkId)],
  ['an item that is neither', columns('tests.share', 'K-1')],
  ['a cell and a link', columns('readings.share', rowId, linkId)],
  ['a link and a table row', columns('crew', rowId, linkId)],
  ['a link that is no id', columns('crew', null, 'k1')],
  ['the id of a row in capitals', columns('readings', rowId.toUpperCase().replace(/^./u, 'A'))],
  ['an opened record with an item', columns('@created', rowId)],
  ['a deleted record with a link', columns('@deleted', null, linkId)],
  ['an assignment without its id', columns('@assigned_party')],
  ['an assignment named by something else', columns('@assigned_party', 'k1')],
  ['an assignment with a link', columns('@assigned_party', rowId, linkId)],
  ['a text of a link that is there', columns('@text.crew', null, linkId)],
  ['a text of a group without its item', columns('@text.tests.share')],
  ['a text of a table row', columns('@text.readings', rowId)],
  ['a text of a slot written another way', columns('@text.crew', '01')],
  ['a text of no field', columns('@text.')],
]

/** Of texts that do not fit their fields (decision 0034 §4a). */
export const textPlaces: readonly (readonly [ChangePlace, ChangeColumns])[] = [
  [{ at: 'text', field: 'mark_no' }, columns('@text.mark_no')],
  [
    { at: 'textPart', field: 'tests', groupItem: 'k1', part: 'share' },
    columns('@text.tests.share', 'k1'),
  ],
  [{ at: 'textSlot', field: 'crew', slot: '1' }, columns('@text.crew', '1')],
]
