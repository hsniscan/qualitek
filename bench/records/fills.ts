/**
 * Counting how far the welds are from the rules, and how many have a value of each rule (decision 0030 §5; decision 0023,
 * NK-3 §7): 100,000 welds, 200 rules and nine rates, each from a rule and right as it stands. That is what is counted
 * whenever somebody opens the table of the rules. The page waits for it without holding anything up.
 */
import type { ScopedDb } from '../../db/src/query.ts'
import type { ScratchDatabase } from '../../db/src/testing/scratch.ts'
import { countFills } from '../../libs/engine/src/index.ts'
import type { FillsCount } from '../../libs/engine/src/index.ts'
import type { Line } from './lists.ts'
import { accessOf, models, WHO } from './world.ts'
import type { World } from './world.ts'

type Client = Awaited<ReturnType<ScratchDatabase['owner']>>

const RULES = 200
const METHODS = ['mt_pt', 'rt', 'ut', 'paut', 'pmi', 'ferrite', 'pwht', 'ht']
const LIMIT = 8000

/** The n-th rule is for the welds of n inches. */
const ruleOf = (n: number): object => ({
  ...{ rule_no: `NDT-${String(n).padStart(3, '0')}`, size_min: n, size_max: n, vt_rate: n % 100 },
  rates: Object.fromEntries(METHODS.map((method, i) => [method, { percent: (n + i) % 100 }])),
})

async function loadRules(client: Client, at: World): Promise<string> {
  const { rows } = await client.query<{ version: string }>(
    `select definition_version_id as version from record where type = 'weld' limit 1`,
  )
  const version = rows[0]?.version ?? ''
  await client.query(
    `insert into record (id, account_id, project_id, type, key, data, definition_version_id, created_by, updated_by)
     select gen_random_uuid(), $1, $2, 'ndt_rule', d ->> 'rule_no', d, $3, $4, $4 from jsonb_array_elements($5::jsonb) d`,
    [at.accountId, at.projectId, version, at.me, JSON.stringify(Array.from({ length: RULES }, (_v, i) => ruleOf(i + 1)))],
  )
  await client.query(
    `update record w set data = w.data || jsonb_build_object(
              'size_inch', s.n, 'vt_rate', r.data -> 'vt_rate', 'vt_rule', r.key,
              'ndt', (select jsonb_object_agg(m, jsonb_build_object('group_rate', r.data #> array['rates', m, 'percent'], 'group_rule', r.key))
                        from unnest($1::text[]) m))
       from (select id, 1 + abs(hashtext(id::text)) % $2 as n from record where type = 'weld') s
       join record r on r.type = 'ndt_rule' and (r.data ->> 'size_min')::int = s.n
      where w.id = s.id`,
    [METHODS, RULES],
  )
  await client.query('vacuum analyze record')
  return version
}

const summary = (count: FillsCount | null): string =>
  count === null || !('types' in count)
    ? 'nothing'
    : count.types.map(({ changes, used }) => `${String(changes)} ${String(used.length)}`).join()

export async function fillLines(client: Client, at: World): Promise<readonly Line[]> {
  const definitionVersionId = await loadRules(client, at)
  const asker = { access: accessOf(WHO.wide), models, at, definitionVersionId }
  return [
    {
      name: `${String(RULES)} kural, dokuz oran; değişecek bir şey yok`,
      limit: LIMIT,
      work: async (tx: ScopedDb) => {
        const told = summary(await countFills(tx, asker, 'ndt_rule'))
        if (told !== `0 ${String(RULES)}`) throw new Error(`counted: ${told}`)
      },
    },
  ]
}
