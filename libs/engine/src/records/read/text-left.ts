/**
 * What of a text that names several records would be gone when only some of them are linked in its place (decision 0034
 * §4a). Asked by the comparison of a file and by the writer: what one of them says, the other says too. A part that names
 * a record the person does not see is told like one that names none.
 */
import type { ScopedDb } from '@qualitek/db/query'
import { joinedParts, listedParts, namesSeveral } from '../model/cell-parts.ts'
import type { TextLeaving } from '../model/text-plan.ts'
import { compared, recordsCalled } from './called.ts'
import type { RecordReader } from './load.ts'

type Called = ReadonlyMap<string, readonly string[]>

/** The parts that name none of `to`; taken apart as the text of a cell is (cell-parts.ts). */
function partsNotIn({ text, to }: TextLeaving, called: Called): readonly string[] {
  const idsOf = (part: string): readonly string[] => called.get(compared(part)) ?? []
  const isLinked = (part: string): boolean => idsOf(part).some((id) => to.includes(id))
  if (isLinked(text)) return []
  return listedParts(text).flatMap((part) => {
    if (isLinked(part)) return []
    const own = namesSeveral(part) ? joinedParts(part) : [part]
    // one that says nothing of its parts is told as it is written
    return own.some((one) => idsOf(one).length > 0) ? own.filter((one) => !isLinked(one)) : [part]
  })
}

/** For each text, in their order. Empty: everything it names is linked. */
export async function partsLeft(
  tx: ScopedDb,
  reader: Pick<RecordReader, 'access' | 'models' | 'at'>,
  leaving: readonly TextLeaving[],
): Promise<readonly (readonly string[])[]> {
  const byField = new Map<TextLeaving['field'], Called>()
  for (const [field, some] of Map.groupBy(leaving, (one) => one.field)) {
    const names = some.flatMap(({ text }) => {
      const parts = listedParts(text)
      return [text, ...parts, ...parts.flatMap(joinedParts)]
    })
    const asked = [...new Map(names.map((name) => [compared(name), name])).values()]
    const found = await recordsCalled(
      tx,
      reader,
      field,
      asked.map((text) => ({ text, ground: null })),
      'all',
    )
    byField.set(field, new Map(asked.map((name, n) => [compared(name), found[n] ?? []])))
  }
  return leaving.map((one) => partsNotIn(one, byField.get(one.field) ?? new Map()))
}
