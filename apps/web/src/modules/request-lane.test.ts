import { describe, expect, it } from 'vitest'
import { createLane, type Lane } from './request-lane.ts'

const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve()
}

interface Asking {
  readonly result: () => string | null | undefined
  readonly answer: () => Promise<void>
}

function world(atOnce: number): {
  readonly asked: readonly string[]
  readonly ask: (name: string, isWanted?: () => boolean, first?: boolean) => Asking
} {
  const lane: Lane = createLane(atOnce)
  const asked: string[] = []
  return {
    asked,
    ask: (name, isWanted = () => true, first = false) => {
      let result: string | null | undefined
      let answer = (): void => undefined
      void lane
        .run(
          () =>
            new Promise<string>((resolve) => {
              asked.push(name)
              answer = () => {
                resolve(name)
              }
            }),
          { isWanted, first },
        )
        .then((got) => {
          result = got
        })
      return {
        result: () => result,
        answer: async () => {
          answer()
          await settle()
        },
      }
    },
  }
}

describe('questions that wait their turn', () => {
  it('are asked as many at a time as there is room for', async () => {
    const { asked, ask } = world(2)
    const [a, b] = [ask('a'), ask('b')]
    ask('c')
    await settle()
    expect(asked).toEqual(['a', 'b'])
    await b.answer()
    expect(asked).toEqual(['a', 'b', 'c'])
    expect([a.result(), b.result()]).toEqual([undefined, 'b'])
  })

  it('are not asked when nobody wants them any more: only the last of many is', async () => {
    const { asked, ask } = world(1)
    let newest = 0
    const nth = (n: number): Asking => {
      newest = n
      return ask(String(n), () => newest === n)
    }
    const all = [1, 2, 3, 4].map(nth)
    await settle()
    expect(asked).toEqual(['1'])
    await all[0]?.answer()
    expect(asked).toEqual(['1', '4'])
    expect(all.slice(1, 3).map(({ result }) => result())).toEqual([null, null])
  })

  it('go before the others when somebody looks at them', async () => {
    const { asked, ask } = world(1)
    const first = ask('count')
    ask('count again')
    ask('options', () => true, true)
    await settle()
    await first.answer()
    expect(asked).toEqual(['count', 'options'])
  })

  it('leave their place also when they fail', async () => {
    const lane = createLane(1)
    const turn = { isWanted: () => true }
    await expect(lane.run(() => Promise.reject(new Error('down')), turn)).rejects.toThrow('down')
    await expect(lane.run(() => Promise.resolve('up'), turn)).resolves.toBe('up')
  })
})
