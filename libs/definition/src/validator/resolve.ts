/**
 * Field path resolution (port of `Validator.resolve` / `_resolve`): plain fields, link traversal (with `[n]`
 * indexes on many-links), field-group items ('rt.field' or '{method}.field'), the 'children' reverse hop,
 * '<record_type>.<link field>' reverse hops and the choice 'label' suffix. Every hop is noted for ownership.
 */
import { pyStr } from '../json/py.ts'
import { get, has, isArray, isObject } from '../json/value.ts'
import type { JsonValue } from '../json/value.ts'
import { err, note } from './state.ts'
import type { FieldDef, Group, Ref, State } from './state.ts'

export const GROUP_ITEM = '{method}'

export class ResolveError extends Error {
  override readonly name = 'ResolveError'
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** fdef null: the path ends on a set of records of `finalRt` (a reverse hop or a link end). */
export interface Resolved {
  readonly fdef: FieldDef | null
  readonly owner: string
  readonly key: string | null
  readonly finalRt: string
}

export interface ResolveOptions {
  readonly allowReverse?: boolean
  readonly allowRecords?: boolean
  /** An index is allowed only on a link with slots, where it names a place that stays. */
  readonly placesOnly?: boolean
  /** Report every hop through note() under this location. */
  readonly where?: string
}

export function groupField(
  v: State,
  rt: string,
  item: string,
  fname: string,
):
  | { onlyFor: true; group: string }
  | { onlyFor: false; field: FieldDef; group: string }
  | undefined {
  for (const [g, gd] of v.groups.get(rt) ?? []) {
    if ((item === GROUP_ITEM || gd.items.has(item)) && has(gd.fields, fname)) {
      const f = gd.fields[fname]
      const onlyFor = get(f, 'only_for')
      if (
        item !== GROUP_ITEM &&
        isTruthyList(onlyFor) &&
        !(isArray(onlyFor) && onlyFor.includes(item))
      ) {
        return { onlyFor: true, group: g }
      }
      return { onlyFor: false, field: isObject(f) ? f : {}, group: g }
    }
  }
  return undefined
}

function isTruthyList(v: JsonValue | undefined): boolean {
  return isArray(v)
    ? v.length > 0
    : v !== undefined && v !== null && v !== false && v !== '' && v !== 0
}

export function isGroupItem(v: State, rt: string, seg: string): boolean {
  if (seg === GROUP_ITEM) return true
  for (const gd of (v.groups.get(rt) ?? new Map<string, Group>()).values())
    if (gd.items.has(seg)) return true
  return false
}

/** A record type id as found in the definition (Python passes whatever `.get()` returned). */
export type RtArg = JsonValue | undefined

const INDEXED = /^(.+)\[(\d+)\]$/u

interface Walk {
  readonly hops: Ref[]
  readonly result: Resolved
}

function walk(v: State, rt: RtArg, path: string, opts: ResolveOptions): Walk {
  const { allowReverse = true, allowRecords = false, placesOnly = false } = opts
  if (typeof rt !== 'string' || !v.rts.has(rt)) {
    throw new ResolveError('path.unknown_record_type', `unknown record type '${pyStr(rt)}'`)
  }
  const segs = path.split('.')
  let cur = rt
  let i = 0
  let fdef: FieldDef | null = null
  let owner = rt
  let key: string | null = null
  const hops: Ref[] = [['rt', rt]]
  const done = (r: Resolved): Walk => ({ hops, result: r })
  while (i < segs.length) {
    const raw = segs[i] as string
    const m = INDEXED.exec(raw)
    const seg = m ? (m[1] as string) : raw
    const model = v.rts.get(cur)
    const fields = model?.fields ?? {}
    if (
      m &&
      !Object.hasOwn(fields, seg) &&
      (seg === 'children' || v.rts.has(seg) || isGroupItem(v, cur, seg))
    )
      throw notManyLink(seg, m[2] as string)
    if (Object.hasOwn(fields, seg)) {
      const f = fields[seg] as FieldDef
      fdef = f
      owner = cur
      key = seg
      if (m) checkIndex(f, seg, m[2] as string, placesOnly)
      hops.push(['field', cur, seg])
      i += 1
    } else if (isGroupItem(v, cur, seg)) {
      if (i + 1 >= segs.length) {
        throw new ResolveError(
          'path.group_item_without_field',
          `field-group item '${seg}' must be followed by a field name in '${path}'`,
        )
      }
      const next = segs[i + 1] as string
      const gf = groupField(v, cur, seg, next)
      if (gf === undefined) {
        throw new ResolveError(
          'path.unknown_group_field',
          `no field-group field '${next}' for item '${seg}' in record type '${cur}'`,
        )
      }
      if (gf.onlyFor) {
        throw new ResolveError(
          'path.group_field_only_for',
          `field '${next}' of group '${gf.group}' is not generated for '${seg}' (only_for)`,
        )
      }
      fdef = gf.field
      owner = cur
      key = `${gf.group}.${next}`
      hops.push(['field', cur, gf.group])
      i += 2
    } else if (seg === 'children' && (model?.childrenOf.length ?? 0) > 0 && allowReverse) {
      const kids = model?.childrenOf ?? []
      owner = cur
      cur = kids[0] as string
      fdef = null
      key = 'children'
      hops.push(['rt', cur])
      i += 1
      continue
    } else if (allowReverse && isReverseHop(v, cur, segs, i)) {
      const link = segs[i + 1] as string
      cur = seg
      fdef = null
      owner = seg
      key = link
      hops.push(['rt', seg], ['field', seg, link])
      i += 2
      continue
    } else {
      throw new ResolveError(
        'path.not_a_field',
        `'${seg}' is not a field of '${cur}' (path '${path}')`,
      )
    }
    if (i < segs.length) {
      const f = fdef
      const t = get(f, 'type')
      if (t === 'link') {
        const to = get(f, 'to')
        if (typeof to !== 'string' || !v.rts.has(to)) {
          throw new ResolveError(
            'path.unknown_link_target',
            `link '${pyStr(key)}' points to unknown record type '${pyStr(to)}'`,
          )
        }
        cur = to
        fdef = null
        hops.push(['rt', cur])
        continue
      }
      if ((t === 'choice' || t === '_state') && segs[i] === 'label' && i === segs.length - 1) {
        return done({ fdef: { type: 'text' }, owner, key, finalRt: cur })
      }
      throw new ResolveError(
        'path.cannot_traverse',
        `cannot traverse past '${pyStr(key)}' (type ${pyStr(t)}) in '${path}'`,
      )
    }
  }
  if (fdef === null && !allowRecords) return done({ fdef: null, owner, key, finalRt: cur })
  return done({ fdef, owner, key, finalRt: cur })
}

function notManyLink(seg: string, text: string): ResolveError {
  const message = `index [${text}] used on '${seg}' which is not a many-link`
  return new ResolveError('path.index_on_single_value', message)
}

function checkIndex(f: FieldDef, seg: string, text: string, placesOnly: boolean): void {
  if (!(get(f, 'type') === 'link' && isTruthyList(get(f, 'many')))) throw notManyLink(seg, text)
  const max = get(f, 'max')
  if (max !== undefined && max !== null && Number(text) >= Number(max)) {
    throw new ResolveError(
      'path.index_exceeds_max',
      `index [${text}] exceeds max ${pyStr(max)} of '${seg}'`,
    )
  }
  if (placesOnly && !isTruthyList(get(f, 'slots'))) {
    const message = `index [${text}] used on '${seg}', which has no places of its own (slots)`
    throw new ResolveError('path.index_without_slots', message)
  }
}

function isReverseHop(v: State, cur: string, segs: readonly string[], i: number): boolean {
  const seg = segs[i] as string
  const next = segs[i + 1]
  const model = v.rts.get(seg)
  if (model === undefined || next === undefined || !Object.hasOwn(model.fields, next)) return false
  const f = model.fields[next]
  return get(f, 'type') === 'link' && get(f, 'to') === cur
}

/** Resolve a field path from record type rt; throws ResolveError with a readable message. */
export function resolve(v: State, rt: RtArg, path: string, opts: ResolveOptions = {}): Resolved {
  const w = walk(v, rt, path, opts)
  if (opts.where !== undefined) {
    for (const h of w.hops) note(v, opts.where, h)
  }
  return w.result
}

/** resolve() reporting a failure as an error at `where`; undefined on failure. */
export function tryResolve(
  v: State,
  where: string,
  rt: RtArg,
  path: string,
  opts: Omit<ResolveOptions, 'where'> = {},
): Resolved | undefined {
  try {
    return resolve(v, rt, path, { ...opts, where })
  } catch (e) {
    if (e instanceof ResolveError) {
      err(v, where, e.code, e.message)
      return undefined
    }
    throw e
  }
}

/** A path of a list that is shown, sorted or broken down by: it may name one place of a link with slots. */
export function resolveShown(
  v: State,
  where: string,
  rt: RtArg,
  path: string,
): Resolved | undefined {
  return tryResolve(v, where, rt, path, { placesOnly: true })
}

/** resolve() without notes or errors; undefined on failure. */
export function quietResolve(
  v: State,
  rt: RtArg,
  path: string,
  opts: Omit<ResolveOptions, 'where'> = {},
): Resolved | undefined {
  try {
    return resolve(v, rt, path, opts)
  } catch (e) {
    if (e instanceof ResolveError) return undefined
    throw e
  }
}
