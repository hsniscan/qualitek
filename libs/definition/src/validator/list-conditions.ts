/**
 * What the filter of a list may ask: the `where` of a grid and of its ready filters (port of tools/list_conditions.py,
 * whose docstring says why; decision 0021 §3). The engine asks the same of what it has read (isListable): a project
 * keeps the definition it was installed with.
 */
import { arr, get, has, isArray, isObject, isString } from '../json/value.ts'
import type { Maybe } from '../json/value.ts'
import { pyStr } from '../json/py.ts'
import { quietResolve, tryResolve } from './resolve.ts'
import { valueDef } from './rollups.ts'
import { err } from './state.ts'
import type { State } from './state.ts'
import { fieldKind, literalProblem } from './value-types.ts'

const MOMENT =
  /^([0-9]{4})-([0-9]{2})-([0-9]{2})(T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9](\.[0-9]{1,9})?)?(Z|[+-](0[0-9]|1[0-4]):[0-5][0-9]))?$/
/** Those the engine keeps (LIMITS.years). */
const YEARS = { first: 1900, last: 2200 }
/** Links a path goes through or ends at (LIMITS.pathLinks of the engine). */
const PATH_LINKS = 4
const OPS = ['is', 'is_not', 'in', 'gt', 'gte', 'lt', 'lte', 'contains'] as const

/** Report what a list of records of type `rt` cannot filter by. */
export function checkListCondition(v: State, where: string, c: Maybe, rt: string): void {
  if (!isObject(c)) return
  if (has(c, 'all') || has(c, 'any')) {
    const key = has(c, 'all') ? 'all' : 'any'
    arr(get(c, key)).forEach((sub, i) => {
      checkListCondition(v, `${where}.${key}[${String(i)}]`, sub, rt)
    })
    return
  }
  if (has(c, 'not')) {
    checkListCondition(v, `${where}.not`, get(c, 'not'), rt)
    return
  }
  const word = ['related', 'each', 'shares'].find((one) => has(c, one))
  if (word !== undefined) {
    err(v, where, 'list_condition_kind', `a list cannot be filtered by '${word}' yet`)
    return
  }
  checkPath(v, where, rt, get(c, 'field'))
  const ops = OPS.filter((op) => has(c, op))
  const isMoment = ops.length > 0 && isMomentField(v, rt, pyStr(get(c, 'field')))
  for (const op of ops) checkValues(v, `${where}.${op}`, get(c, op), isMoment)
}

/** No list can be asked by a place that has no number, nor through any number of links. */
function checkPath(v: State, where: string, rt: string, path: Maybe): void {
  // what does not resolve is reported by the reference check
  if (!isString(path) || quietResolve(v, rt, path) === undefined) return
  const isPlaced = quietResolve(v, rt, path, { placesOnly: true }) !== undefined
  if (!isPlaced) tryResolve(v, where, rt, path, { placesOnly: true })
  const segments = path.split('.')
  const links = segments.filter((_, i) => {
    const end = quietResolve(v, rt, segments.slice(0, i + 1).join('.'))
    return get(end?.fdef ?? undefined, 'type') === 'link'
  })
  if (links.length <= PATH_LINKS) return
  const message = `a list cannot be filtered through more than ${String(PATH_LINKS)} links ('${path}')`
  err(v, where, 'list_condition_long_path', message)
}

function isMomentField(v: State, rt: string, path: string): boolean {
  // what does not resolve is reported by the reference check
  const r = quietResolve(v, rt, path)
  return r !== undefined && fieldKind(valueDef(v, r.owner, r.fdef)) === 'datetime'
}

function checkValues(v: State, where: string, val: Maybe, isMoment: boolean): void {
  for (const x of isArray(val) ? val : [val]) {
    if (!isString(x)) continue
    if (x === 'this' || x.startsWith('this.')) {
      const message = `a list cannot compare a field with another one of the same record yet ('${x}')`
      err(v, where, 'list_condition_same_record', message)
    } else if (isMoment && x !== 'today') {
      checkMoment(v, where, x)
    }
  }
}

function checkMoment(v: State, where: string, x: string): void {
  const said = x.startsWith('settings.') ? get(get(v.settings, x.slice(9)), 'value') : x
  // what is no date-time at all, value-types.ts reports; of a setting it does not look at the value
  const isReported = said === x && literalProblem(said, 'datetime') !== undefined
  if (!isString(said) || isReported || isDayOrMoment(said)) return
  const message = `'${said}' is not a moment a list can filter by: write a day, or a time with its zone (2026-01-31T10:00:00Z)`
  err(v, where, 'list_condition_moment', message)
}

function isDayOrMoment(text: string): boolean {
  const [, year, month, day] = MOMENT.exec(text) ?? []
  if (year === undefined || text.endsWith('\n')) return false
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const isReal = date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day)
  return isReal && Number(year) >= YEARS.first && Number(year) <= YEARS.last
}
