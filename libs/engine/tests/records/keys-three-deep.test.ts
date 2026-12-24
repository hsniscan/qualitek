// A record between two others whose own change is refused (key-book.ts, hanging.ts): it keeps its name and still follows
// the one it stands on, and what stands on it follows too. By hand: requests at random rarely come this deep.
import { expect, it } from 'vitest'
import { withKeys } from '../../src/records/write/rekey.ts'
import { worldOf } from './keys-world.ts'
import type { Name, Stood } from './keys-world.ts'
import { id } from './made-up.ts'

const [ASSET, NODE, ...LEAVES] = [1, 2, 3, 4].map(id) as [string, string, string, string]

const stood = (one: string, type: Name, more: Pick<Stood, 'key' | 'data' | 'links'>): Stood => ({
  ...{ id: one, type, inBin: false, ...more },
})

it('what hangs on a record that is not renamed after all goes with what that one hangs on', async () => {
  const standing = [
    stood(ASSET, 'asset', { key: 'c', data: { no: 'c' }, links: {} }),
    stood(NODE, 'node', { key: 'c|n', data: { name: 'n' }, links: { asset: ASSET } }),
    ...LEAVES.map((leaf, i) => {
      const tag = `t${String(i)}`
      return stood(leaf, 'leaf', { key: `c|n|${tag}`, data: { tag }, links: { node: NODE } })
    }),
  ]
  const { rows, asked } = worldOf(new Map(standing.map((one) => [one.id, one])), [
    { op: 'update', id: ASSET, type: 'asset', data: { no: 'a' } },
    // nothing is left to call it by
    { op: 'update', id: NODE, type: 'node', data: { name: null }, links: { asset: null } },
  ])
  const { refused, rekeyed } = await withKeys(rows, asked)
  expect(refused.map((one) => [one.id, one.fields[0]?.code])).toEqual([[NODE, 'key_empty']])
  expect(Object.fromEntries(rekeyed.map((one) => [one.id, one.key]))).toEqual({
    ...{ [ASSET]: 'a', [NODE]: 'a|n' },
    ...{ [LEAVES[0]]: 'a|n|t0', [LEAVES[1]]: 'a|n|t1' },
  })
})
