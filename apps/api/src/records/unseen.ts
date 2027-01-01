// What the log is told of a write and nobody else.
import type { RowRefused } from '@qualitek/engine'
import type { Logger } from '../logger.ts'

/** A field the person does not see and that keeps a record back: only the log may name it. */
export function logUnseen(
  logger: Logger,
  at: { readonly projectId: string; readonly type: string },
  refused: readonly RowRefused[],
): void {
  const paths = [...new Set(refused.flatMap((one) => one.forLog().map(({ path }) => path)))]
  if (paths.length > 0)
    logger.info('records kept back by fields the person does not see', { ...at, paths })
}
