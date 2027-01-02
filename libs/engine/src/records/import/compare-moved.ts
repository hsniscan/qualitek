/** Which record each own row of a file is, and the question to the person where its number says another (decision 0035 §5). */
import type { ScopedDb } from '@qualitek/db/query'
import type { RecordGrant } from '../../access/grant.ts'
import type { RecordModel } from '../model/types.ts'
import { readStanding } from '../write/standing.ts'
import type { RecordWriter } from '../write/writer.ts'
import { common, whose } from './compare-answer.ts'
import type { Pointed } from './compare-answer.ts'
import { foldOf, haveNumber, numberOf } from './compare-numbers.ts'
import type { Numbered, NotNumbered } from './compare-numbers.ts'
import { misfitsOf } from './compare-fits.ts'
import { asChange, asShown, numberToday } from './compare-own.ts'
import type { OwnFound, OwnRows } from './compare-own.ts'
import type { AskedRow, FileRow, Found } from './compare-rows.ts'
import { mayRenumber } from './compare-similar.ts'
import type { CompareAnswer, CompareRequest, MayReplace } from './contract.ts'

/** An own row as it was looked up; any other one is only `shown`. */
export interface Looked {
  readonly own: OwnFound | null
  readonly change: FileRow | null
  /** Null: its number was not touched, so it can be no other record. */
  readonly shown: FileRow | null
}
interface Plan {
  readonly own: OwnFound | null
  readonly change: AskedRow | null
  readonly shown: AskedRow | null
}

export async function plansOf(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  model: RecordModel,
  rows: CompareRequest['rows'],
  { found, after }: OwnRows,
): Promise<readonly Plan[]> {
  const pairs = rows.map((asked, n) => ({ asked, own: found[n] ?? null }))
  const renumbered = pairs.flatMap(({ asked, own }) =>
    own?.isNumberTouched === true ? [{ asked, own }] : [],
  )
  const shown =
    renumbered.length === 0 ? [] : await asShown(tx, writer, grant, model, renumbered, after)
  const shownOf = new Map(renumbered.map(({ asked }, n) => [asked, shown[n] ?? null]))
  return pairs.map(({ asked, own }): Plan => {
    if (own !== null)
      return {
        own,
        change: asChange(writer.models, model, asked, own),
        shown: shownOf.get(asked) ?? null,
      }
    const { own: said, ...row } = asked
    const touched = said === undefined ? {} : { touched: new Set(said.touched) }
    return { own, change: null, shown: { ...row, ...touched } }
  })
}

interface Settled {
  /** A question, or why the row is not written. */
  readonly answers: ReadonlyMap<FileRow, CompareAnswer>
  readonly pointed: readonly Pointed[]
  /** A record of its own, as the person said. */
  readonly opened: readonly { readonly row: FileRow; readonly number: Numbered }[]
}

/**
 * Which record each row of a known mark is (decision 0035 §5): that of the mark while its number was not touched or is
 * the one it has today; else what the person says, and until then nothing. A number it only had before is not its own.
 */
export async function settleOwn(
  tx: ScopedDb,
  writer: RecordWriter,
  grant: RecordGrant<'read'>,
  asked: readonly Looked[],
  {
    model,
    mayOpen,
    found,
    mayReplace,
    unnumbered,
  }: {
    readonly model: RecordModel
    readonly mayOpen: boolean
    readonly found: Found
    readonly mayReplace: MayReplace
    readonly unnumbered: (row: FileRow, number: NotNumbered) => CompareAnswer
  },
): Promise<Settled> {
  const settled = {
    answers: new Map<FileRow, CompareAnswer>(),
    pointed: [] as Pointed[],
    opened: [] as { row: FileRow; number: Numbered }[],
  }
  const open: { own: OwnFound; row: FileRow; shown: FileRow }[] = []
  for (const { own, change: row, shown } of asked) {
    if (own === null || row === null) continue
    if (shown !== null) open.push({ own, row, shown })
    else settled.pointed.push({ row, own, number: null, id: own.standing.id, by: 'mark' })
  }
  if (open.length === 0) return settled
  const today = await numberToday(tx, writer, model, open, found)
  const numbers = open.map(({ shown }, n) => ({
    today: today[n],
    shown: numberOf(writer, model, shown, found),
  }))
  const folds = numbers.flatMap((one) =>
    [one.today, one.shown].flatMap((number) =>
      number !== undefined && 'key' in number ? [foldOf(number)] : [],
    ),
  )
  const have = await haveNumber(tx, writer, grant, [...new Set(folds)])
  const heldBy = (number: Numbered | NotNumbered | undefined): readonly string[] =>
    number !== undefined && 'key' in number ? (have.get(foldOf(number)) ?? []) : []
  const others = [...new Set([...have.values()].flat())]
  const standing = await readStanding(tx, writer, {
    ...{ ids: new Map([[model.id, others]]), links: [], rows: [] },
  })
  const misfits = await misfitsOf(tx, writer, model, open, found.opened)
  for (const [n, { own, row, shown }] of open.entries()) {
    const number = numbers[n]
    if (number?.today === undefined) continue
    const { id, version, key } = own.standing
    const [byToday, byShown] = [heldBy(number.today), heldBy(number.shown)]
    if (byToday.includes(id) || byShown.includes(id)) {
      settled.pointed.push({ row, own, number: null, id, by: 'mark' })
      continue
    }
    // neither reading has a number: the page asks about the parts as it does of any row
    if (!('key' in number.today) && !('key' in number.shown)) {
      settled.answers.set(shown, unnumbered(shown, number.shown))
      continue
    }
    const holders = [...new Set([...byToday, ...byShown])].flatMap((one) => {
      const there = standing.get(one)
      return there === undefined ? [] : [{ id: one, version: there.version, key: there.key }]
    })
    const isFree = holders.length === 0
    const mayBe =
      isFree &&
      'key' in number.today &&
      !own.isNumberEmptied &&
      mayRenumber(writer, model, row, own.standing, mayReplace, false)
    // what the writer would refuse it for
    const kept = mayBe ? (misfits[n] ?? []) : []
    const canRenumber = mayBe && kept.length === 0
    const canOpen = isFree && mayOpen && 'key' in number.shown
    const { answer } = own
    if (answer?.do === 'renumber' && canRenumber)
      settled.pointed.push({ row, own, number: null, id, by: 'choice' })
    else if (answer?.do === 'new' && canOpen && 'key' in number.shown) {
      // one of `similar`, which a new record is asked about as any other
      if (shown.as !== null)
        settled.pointed.push({ row: shown, number: number.shown, id: shown.as, by: 'choice' })
      else settled.opened.push({ row: shown, number: number.shown })
    } else if (answer?.do === 'other' && holders.some((one) => one.id === answer.id)) {
      const isToday = byToday.includes(answer.id)
      settled.pointed.push({
        row: isToday ? row : shown,
        number: null,
        id: answer.id,
        by: 'number',
      })
    } else
      settled.answers.set(shown, {
        ...{ ...common(shown), texts: {}, kept, id, version, key },
        ...whose(model, own.standing.view.shows, (field) => own.standing.data[field]),
        ...{ is: 'moved', canRenumber, canOpen, holders },
      })
  }
  return settled
}
