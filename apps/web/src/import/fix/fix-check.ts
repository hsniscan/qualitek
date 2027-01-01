import type { FixAnswer, FixCheck, FixProposal, Move } from './contract.ts'

// What no proposal may do, whoever made it (decision 0034 §4b): a value never goes over another one, two never go to
// one place, and a column that is closed to this is neither left nor entered. Knows no type by name.

/** Where the value of a proposal with `choices` stands; null: it does not say. */
export function sourceOf({ choices, examples }: FixProposal): string | null {
  const paths = Object.keys(examples[0]?.cells ?? {}).filter(
    (path) => choices?.includes(path) !== true,
  )
  return paths.length === 1 ? (paths[0] ?? null) : null
}

/** What is moved with this answer; null: nothing, or the answer is none of the choices. */
export function movesWith(proposal: FixProposal, answer: FixAnswer | null): readonly Move[] | null {
  if (answer?.do !== 'move') return null
  const { moves, choices } = proposal
  if (choices === null) return answer.to === undefined ? moves : null
  const [from, { to }] = [sourceOf(proposal), answer]
  return from === null || to === undefined || !choices.includes(to) ? null : [{ from, to }]
}

const isOnce = (paths: readonly string[]): boolean => new Set(paths).size === paths.length

/** `isOpen`: no part of the number, no company, and a column whose own values mostly fit. */
export const fixCheck =
  (isOpen: (path: string) => boolean): FixCheck =>
  (proposal, { cells }, { columns }) => {
    const { moves, choices } = proposal
    const source = choices === null ? null : sourceOf(proposal)
    if (choices !== null && (source === null || moves.length > 0)) return false
    const froms = source === null ? moves.map(({ from }) => from) : [source]
    const tos = choices ?? moves.map(({ to }) => to)
    if (froms.length === 0 || tos.length === 0 || !isOnce(froms) || !isOnce(tos)) return false
    const mapped = new Set(columns.map(({ path }) => path))
    if (![...froms, ...tos].every((path) => mapped.has(path) && isOpen(path))) return false
    if (moves.some(({ from, to }) => from === to)) return false
    const isEmpty = (path: string): boolean => (cells[path] ?? '') === ''
    const isLeft = (path: string): boolean => choices === null && froms.includes(path)
    return froms.every((path) => !isEmpty(path)) && tos.every((to) => isEmpty(to) || isLeft(to))
  }
