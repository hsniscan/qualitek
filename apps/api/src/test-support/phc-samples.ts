// PHC samples and whether the platform accepts them: password.test.ts runs them through the
// JavaScript parser, auth-phc.db.test.ts through the database's auth_phc_ok. Both must agree.
const HASH43 = Buffer.alloc(32, 7).toString('base64').replace(/=+$/, '')

/** PHC samples and whether the platform accepts them (JS here, SQL in the database test). */
export const PHC_SAMPLES: readonly (readonly [string, boolean])[] = buildSamples()

function buildSamples(): readonly (readonly [string, boolean])[] {
  const salt = 'AAECAwQFBgcICQoLDA0ODw'
  const v = (params: string, s = salt, hash = HASH43, head = '$argon2id$v=19$'): string =>
    `${head}${params}$${s}$${hash}`
  return [
    [v('m=65536,t=3,p=4'), true],
    [v('m=8192,t=1,p=1'), true],
    [v('m=262144,t=10,p=8'), true],
    [v('m=65536,t=3,p=4', 'A'.repeat(86)), true],
    [v('m=65536,t=3,p=4', 'A'.repeat(21)), false],
    [v('m=65536,t=3,p=4', 'A'.repeat(87)), false],
    [v('m=65536,t=3,p=4', `${salt}==`), false],
    [v('m=65536,t=3,p=4', salt, `${HASH43}=`), false],
    [v('m=65536,t=3,p=4', salt, HASH43.slice(1)), false],
    [v('m=65536,t=3,p=4', salt.replace('A', '-')), false],
    [v('m=65536,t=3,p=4', salt, HASH43.replace('B', '_')), false],
    [v('m=65536,t=3,p=4', salt, HASH43, '$argon2i$v=19$'), false],
    [v('m=65536,t=3,p=4', salt, HASH43, '$argon2id$v=16$'), false],
    [v('m=8191,t=3,p=4'), false],
    [v('m=262145,t=3,p=4'), false],
    [v('m=65536,t=0,p=4'), false],
    [v('m=65536,t=11,p=4'), false],
    [v('m=65536,t=3,p=0'), false],
    [v('m=65536,t=3,p=9'), false],
    [v('m=65536,t=3,p=4').replace('m=65536', 'm=00065536'), false],
    [v('t=3,m=65536,p=4'), false],
    [`${v('m=65536,t=3,p=4')}\n`, false],
    [` ${v('m=65536,t=3,p=4')}`, false],
    ['', false],
  ]
}
