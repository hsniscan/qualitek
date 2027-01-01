/**
 * The links of one record as they are when an operation is undone (decision 0019 §6): what it linked ends, what it
 * ended stands again. The only link of a field is one thing, and so is a numbered place: it goes back when the operation
 * left it as it is now, and as a whole. In a list each link is asked by itself.
 */
import { isObject } from '@qualitek/definition/json'
import type { LinkField, RecordModel } from '../model/types.ts'
import type { FieldPlan, LinkEdit, LinkPlan } from '../write/link-plan.ts'
import type { StandingLink } from '../write/standing.ts'
import type { Change, FieldPlace } from './changes.ts'
import type { MemberLink, Members } from './members.ts'
import { same } from './fits.ts'
import type { IsNeeded } from './plan-fields.ts'
import { isAsLeft, partsFit, planParts } from './plan-parts.ts'
import type { LaterParts, PartChange } from './plan-parts.ts'
import { skip } from './skipped.ts'
import type { Skip, SkipCode } from './skipped.ts'

type LinkPlace = Extract<FieldPlace, { readonly at: 'link' | 'linkPart' }>
export const isLinkChange = (change: Change): change is Change<LinkPlace> =>
  change.place.at === 'link' || change.place.at === 'linkPart'

/**
 * The place a link took or left that holds no other one: the field, or one slot of it. Null: not such a change, or one in
 * a list, where each link is asked by itself.
 */
export function onlyPlace(
  model: RecordModel | undefined,
  { place, old, now }: Change,
): string | null {
  if (place.at !== 'link' || (old !== null && now !== null)) return null
  const field = model?.fields.get(place.field)
  if (field?.type !== 'link' || (field.many && !field.slots)) return null
  return field.many ? `${field.path} ${String(placeIn(now ?? old))}` : field.path
}

/** One link the operation wrote. */
interface Touched {
  readonly link: MemberLink
  /** That it stands, and where. */
  readonly own: Change | null
  readonly parts: readonly PartChange[]
}

export interface LinksAsked {
  readonly model: RecordModel
  /** Every live link of the record. */
  readonly now: readonly StandingLink[]
  readonly members: Members
  readonly later: LaterParts
  /** Whether a record is there when the write is done: some come back with it, and some go. */
  readonly isThere: (id: string) => boolean
  readonly needs: IsNeeded
}

const placeIn = (value: unknown): number =>
  isObject(value) && typeof value['position'] === 'number' ? value['position'] : 0

function touchedLinks(
  changes: readonly Change<LinkPlace>[],
  { links }: Members,
): readonly Touched[] {
  return [...Map.groupBy(changes, ({ place }) => place.linkId)].flatMap(([id, all]) => {
    const link = links.get(id)
    if (link === undefined) return []
    return [
      {
        link,
        own: all.find(({ place }) => place.at === 'link') ?? null,
        parts: all.flatMap(({ place, path, old, now }) =>
          place.at === 'linkPart' ? [{ part: place.part, path, old, now }] : [],
        ),
      },
    ]
  })
}

const isAdded = ({ own }: Touched): boolean => own !== null && own.old === null
const isEnded = ({ own }: Touched): boolean => own !== null && own.now === null

/** What becomes of a field, or of a part of it, and what stays as it is. */
interface Plan {
  readonly ended: readonly StandingLink[]
  readonly back: readonly StandingLink[]
  readonly edited: readonly LinkEdit[]
  readonly skipped: readonly Skip[]
}
const NOTHING: Plan = { ended: [], back: [], edited: [], skipped: [] }

/** Why a link that ended cannot stand again; null: it can. */
function unfit(field: LinkField, { link }: Touched, asked: LinksAsked): SkipCode | null {
  if (link.isLive) return 'changed'
  if (asked.members.targets.get(link.target)?.type !== field.to) return 'invalid'
  if (!asked.isThere(link.target)) return 'target_deleted'
  if (field.slots && link.position >= (field.max ?? 0)) return 'invalid'
  return partsFit(field.through, link.through, asked.needs) ? null : 'invalid'
}

/** The only link of a field, or what stands in one place. */
function planOne(
  field: LinkField,
  now: readonly StandingLink[],
  touched: readonly Touched[],
  asked: LinksAsked,
): Plan {
  const [added, ended] = [touched.filter(isAdded), touched.filter(isEnded)]
  const no = (code: SkipCode): Plan => ({ ...NOTHING, skipped: [skip(code, field.path)] })
  const isAsNow =
    now.length === added.length &&
    added.every(({ link }) => link.isLive && isAsLeft(link.id, link.through, asked.later))
  if (!isAsNow || ended.some(({ parts }) => parts.length > 0)) return no('changed')
  const why = ended.flatMap((one) => unfit(field, one, asked) ?? [])[0]
  if (why !== undefined) return no(why)
  // it was a list when they ended
  if (ended.length > 1) return no('too_many')
  return { ...NOTHING, ended: added.map(({ link }) => link), back: ended.map(({ link }) => link) }
}

/** Each link of a list by itself; those that stand again come after the ones that end. */
function planList(
  field: LinkField,
  now: readonly StandingLink[],
  touched: readonly Touched[],
  asked: LinksAsked,
): Plan {
  const skipped: Skip[] = []
  const no = (code: SkipCode, { link }: Touched): void => {
    skipped.push(skip(code, field.path, link.id))
  }
  const ending = touched.filter(isAdded).filter((one) => {
    const { link } = one
    const goes = link.isLive && isAsLeft(link.id, link.through, asked.later)
    if (!goes) no('changed', one)
    return goes
  })
  const gone = new Set(ending.map(({ link }) => link.id))
  const targets = now.filter(({ id }) => !gone.has(id)).map(({ target }) => target)
  const back: StandingLink[] = []
  for (const one of touched.filter(isEnded)) {
    const why =
      one.parts.length > 0
        ? 'changed'
        : (unfit(field, one, asked) ??
          (field.max !== null && targets.length >= field.max
            ? 'too_many'
            : field.through.size === 0 && targets.includes(one.link.target)
              ? 'duplicate'
              : null))
    if (why !== null) no(why, one)
    else {
      targets.push(one.link.target)
      back.push(one.link)
    }
  }
  return { ...NOTHING, ended: ending.map(({ link }) => link), back, skipped }
}

/** A link that stands as before: its place and what is written beside it. */
function planEdits(field: LinkField, touched: readonly Touched[], { needs }: LinksAsked): Plan {
  const plans = touched
    .filter((one) => !isAdded(one) && !isEnded(one))
    .map(({ link, own, parts }): Plan => {
      const { id: item } = link
      if (!link.isLive) return { ...NOTHING, skipped: [skip('changed', field.path, item)] }
      const plan = planParts({ fields: field.through, item, needs }, link.through, parts)
      const isMoved = own !== null && placeIn(own.now) === link.position
      const position = isMoved ? placeIn(own.old) : link.position
      const isChanged = position !== link.position || !same(plan.data, link.through)
      return {
        ...NOTHING,
        edited: isChanged ? [{ link, position, through: plan.data }] : [],
        skipped: [
          ...(own === null || isMoved ? [] : [skip('changed', field.path, item)]),
          ...plan.skipped,
        ],
      }
    })
  return together(plans)
}

const together = (plans: readonly Plan[]): Plan => ({
  ended: plans.flatMap(({ ended }) => ended),
  back: plans.flatMap(({ back }) => back),
  edited: plans.flatMap(({ edited }) => edited),
  skipped: plans.flatMap(({ skipped }) => skipped),
})

function planField(field: LinkField, touched: readonly Touched[], asked: LinksAsked): Plan {
  const now = asked.now.filter((link) => link.field === field.path)
  const members = touched.filter((one) => isAdded(one) || isEnded(one))
  const placed = (): readonly Plan[] => {
    if (members.length === 0) return []
    if (!field.many) return [planOne(field, now, members, asked)]
    if (!field.slots) return [planList(field, now, members, asked)]
    return [...Map.groupBy(members, ({ link }) => link.position)].map(([slot, own]) =>
      planOne(
        field,
        now.filter(({ position }) => position === slot),
        own,
        asked,
      ),
    )
  }
  const plan = together([...placed(), planEdits(field, touched, asked)])
  const left = now.length - plan.ended.length + plan.back.length
  if (plan.ended.length === 0 || left > 0 || !asked.needs(field)) return plan
  // the field was empty before, and has to have a link by now
  return { ...plan, ended: [], skipped: [...plan.skipped, skip('invalid', field.path)] }
}

export interface UndoneLinks {
  readonly links: LinkPlan
  readonly skipped: readonly Skip[]
}

export function planLinkUndo(
  changes: readonly Change<LinkPlace>[],
  asked: LinksAsked,
): UndoneLinks {
  const { model, now, members } = asked
  const byField = Map.groupBy(touchedLinks(changes, members), ({ link }) => link.field)
  const skipped: Skip[] = []
  const plans = [...byField].flatMap(([name, touched]): (readonly [string, FieldPlan])[] => {
    const field = model.fields.get(name)
    if (field?.type !== 'link') {
      skipped.push(
        field === undefined ? { code: 'field_gone', place: null } : skip('invalid', name),
      )
      return []
    }
    const plan = planField(field, touched, asked)
    skipped.push(...plan.skipped)
    const { ended, back, edited } = plan
    const gone = new Set(ended.map(({ id }) => id))
    const after = [...now.filter((link) => link.field === name && !gone.has(link.id)), ...back].map(
      ({ target, position }) => ({ field: name, target, position }),
    )
    return [[name, { ended, back, edited, after, added: [], stands: [] }]]
  })
  const fields = new Map(plans)
  const all = <T>(of: (plan: FieldPlan) => readonly T[]): readonly T[] =>
    plans.flatMap(([, p]) => of(p))
  const [ended, back, edited] = [all((p) => p.ended), all((p) => p.back), all((p) => p.edited)]
  const engine = changes.filter(({ place, byEngine }) => place.at === 'link' && byEngine)
  return {
    links: {
      ...{ byField: fields, ended, back, edited, added: [] },
      after: [...now.filter(({ field }) => !fields.has(field)), ...all((p) => p.after)].map(
        ({ field, target, position }) => ({ field, target, position }),
      ),
      byEngine: new Set(engine.map(({ place }) => place.linkId)),
      changesNothing: ended.length + back.length + edited.length === 0,
    },
    skipped,
  }
}
