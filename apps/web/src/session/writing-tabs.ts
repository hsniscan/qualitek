import { WRITES_KEPT } from './writes-kept.ts'

// Which tabs of this browser may have something that is not saved. Signing out asks the others, and waits
// for their answers: where there is no other one it ends the session at once.

const NAME = `${WRITES_KEPT}tab`

const locks = (): LockManager | undefined => (navigator as Partial<Navigator>).locks

/** This tab may have something, until the function it gives back is called. */
export function sayWriting(): () => void {
  let leave = (): void => undefined
  const left = new Promise<void>((resolve) => {
    leave = resolve
  })
  // Without locks nobody can be told, and the others take it that there is one (`othersWrite`).
  locks()
    ?.request(NAME, { mode: 'shared' }, () => left)
    .catch(() => undefined)
  return leave
}

/** `own`: this tab has said so itself. True also when nobody can say. */
export async function othersWrite(own: boolean): Promise<boolean> {
  try {
    const all = await locks()?.query()
    const held = all?.held?.filter(({ name }) => name === NAME)
    return held === undefined || held.length > (own ? 1 : 0)
  } catch {
    return true
  }
}
