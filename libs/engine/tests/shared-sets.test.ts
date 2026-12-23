// Which ways share a set in one statement (decision 0014 §8, rule 7): only those that go through the same records. Two
// that were taken for one another would open to the second what belongs to the first; pairs that differ in one part of a
// step are too rare in random worlds to rely on.
import { expect, it } from 'vitest'
import { sharedSets, waySets } from '../src/access/way-sets.ts'
import type { Holder, LinkStep, Way } from '../src/index.ts'
import { US } from './support.ts'

const AT = { projectId: '00000000-0000-4000-8000-0000000000ff' }

/** 'sheet.jobs>job' is walked from the sheet, 'job.jobs<sheet' from the job a link of the sheet points to. */
function step(text: string): LinkStep {
  const [, from = '', field = '', arrow, to = ''] = /^(\w+)\.(\w+)([<>])(\w+)$/u.exec(text) ?? []
  return { from, field, reverse: arrow === '<', to }
}
const via = (link: string, holder: Holder = 'assigned'): Way => ({
  kind: 'via',
  link: link.split(' ').map(step),
  holder,
})

const FIRST = 'sheet.jobs>job'
const PAIRS: readonly (readonly [differs: string, one: Way, other: Way, shared: number])[] = [
  ['nothing: the whole way and what it starts from', via(FIRST), via(FIRST), 2],
  ['the field', via('job.doc>doc'), via('job.draft>doc'), 1],
  ['the direction', via('job.origin>job'), via('job.origin<job'), 1],
  ['the type it starts at', via('sheet.jobs>job'), via('call.jobs>job'), 1],
  ['the field of the second step', via(`${FIRST} job.doc>doc`), via(`${FIRST} job.draft>doc`), 1],
  [
    'the direction of the second step',
    via(`${FIRST} job.origin>job`),
    via(`${FIRST} job.origin<job`),
    1,
  ],
  [
    'the first of two steps alone: the second is shared',
    via(`${FIRST} job.doc>doc`),
    via('call.jobs>job job.doc>doc'),
    2,
  ],
  ['the type it arrives at', via('job.doc>doc'), via('job.crew>person'), 0],
  ['the holder', via(FIRST), via(FIRST, 'owner'), 0],
]

it.each(PAIRS)('ways that differ in %s', (_differs, one, other, shared) => {
  const ways = [one, other]
  for (const order of [ways, ways.toReversed()]) {
    const sets = sharedSets(order.map((way) => [way, US] as const))
    // the type of the rows plays no part in the sets of a way through a link
    for (const way of order) expect(waySets('sheet', [way], US, AT, sets)).toHaveLength(1)
    expect(sets.queries()).toHaveLength(shared)
  }
})
