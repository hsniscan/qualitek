// HMAC-SHA256 that answers at once. The one of the browser answers by a promise, which for the millions of cells of a
// file costs far more than the hashing (decision 0035 §4). Held to that of Node in hmac.test.ts.

/** The first 32 bits of the fractional parts of the roots of the first primes (FIPS 180-4). */
function rootsOf(count: number, power: number): Int32Array {
  const found: number[] = []
  for (let n = 2; found.length < count; n += 1)
    if (found.every((_, at) => n % (primes[at] as number) !== 0)) {
      primes[found.length] = n
      found.push(bitsOf(n, power))
    }
  return Int32Array.from(found)
}
const primes: number[] = []
/** Exact: a float has too few digits for the cube roots. */
function bitsOf(prime: number, power: number): number {
  const scaled = BigInt(prime) << BigInt(32 * power)
  let [low, high] = [0n, 1n << 40n]
  while (high - low > 1n) {
    const middle = (low + high) / 2n
    if (middle ** BigInt(power) <= scaled) low = middle
    else high = middle
  }
  return Number(BigInt.asIntN(32, low))
}

const K = rootsOf(64, 3)
const START = rootsOf(8, 2)
const W = new Int32Array(64)
const BLOCK = 64

/** Takes one block of `bytes` into `state`. */
function compress(state: Int32Array, bytes: Uint8Array, from: number): void {
  for (let i = 0, at = from; i < 16; i += 1, at += 4)
    W[i] =
      ((bytes[at] as number) << 24) |
      ((bytes[at + 1] as number) << 16) |
      ((bytes[at + 2] as number) << 8) |
      (bytes[at + 3] as number)
  for (let i = 16; i < 64; i += 1) {
    const x = W[i - 15] as number
    const y = W[i - 2] as number
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)
    W[i] = ((W[i - 16] as number) + s0 + (W[i - 7] as number) + s1) | 0
  }
  let a = state[0] as number
  let b = state[1] as number
  let c = state[2] as number
  let d = state[3] as number
  let e = state[4] as number
  let f = state[5] as number
  let g = state[6] as number
  let h = state[7] as number
  for (let i = 0; i < 64; i += 1) {
    const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
    const t1 = (h + s1 + ((e & f) ^ (~e & g)) + (K[i] as number) + (W[i] as number)) | 0
    const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
    const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0
    h = g
    g = f
    f = e
    e = (d + t1) | 0
    d = c
    c = b
    b = a
    a = (t1 + t2) | 0
  }
  state[0] = ((state[0] as number) + a) | 0
  state[1] = ((state[1] as number) + b) | 0
  state[2] = ((state[2] as number) + c) | 0
  state[3] = ((state[3] as number) + d) | 0
  state[4] = ((state[4] as number) + e) | 0
  state[5] = ((state[5] as number) + f) | 0
  state[6] = ((state[6] as number) + g) | 0
  state[7] = ((state[7] as number) + h) | 0
}

const last = new Uint8Array(2 * BLOCK)
/** Hashes the rest of a message of which one block is in `state` already. */
function finish(state: Int32Array, message: Uint8Array, length: number): void {
  let at = 0
  for (; length - at >= BLOCK; at += BLOCK) compress(state, message, at)
  const rest = length - at
  const end = rest + 9 > BLOCK ? 2 * BLOCK : BLOCK
  last.fill(0, 0, end)
  for (let i = 0; i < rest; i += 1) last[i] = message[at + i] as number
  last[rest] = 0x80
  const bits = (BLOCK + length) * 8
  last[end - 4] = bits >>> 24
  last[end - 3] = bits >>> 16
  last[end - 2] = bits >>> 8
  last[end - 1] = bits
  compress(state, last, 0)
  if (end > BLOCK) compress(state, last, BLOCK)
}

const encoder = new TextEncoder()
/** Longer than any text of a cell: three bytes for each letter Excel takes. */
const bytes = new Uint8Array(3 * 33_000)
function bytesOf(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code > 127 || i >= bytes.length) {
      if (text.length * 3 > bytes.length) throw new Error('too long to hash')
      return encoder.encodeInto(text, bytes).written
    }
    bytes[i] = code
  }
  return text.length
}

/** One key, asked for the code of many short texts. */
export class Hmac {
  readonly #inner = new Int32Array(8)
  readonly #outer = new Int32Array(8)
  readonly #state = new Int32Array(8)
  readonly #pad = new Uint8Array(BLOCK)
  readonly #found = new Uint8Array(32)

  /** At most 64 bytes of `key`. */
  setKey(key: Uint8Array, length = key.length): void {
    if (length > BLOCK) throw new Error('too long a key')
    for (let i = 0; i < BLOCK; i += 1) this.#pad[i] = (i < length ? (key[i] as number) : 0) ^ 0x36
    this.#inner.set(START)
    compress(this.#inner, this.#pad, 0)
    for (let i = 0; i < BLOCK; i += 1) this.#pad[i] = (this.#pad[i] as number) ^ 0x36 ^ 0x5c
    this.#outer.set(START)
    compress(this.#outer, this.#pad, 0)
  }
  /** The 32 bytes of the code; they are others after the next call. */
  of(text: string): Uint8Array {
    this.#state.set(this.#inner)
    finish(this.#state, bytes, bytesOf(text))
    this.#write()
    this.#state.set(this.#outer)
    finish(this.#state, this.#found, 32)
    this.#write()
    return this.#found
  }
  #write(): void {
    for (let i = 0; i < 8; i += 1) {
      const word = this.#state[i] as number
      this.#found[4 * i] = word >>> 24
      this.#found[4 * i + 1] = word >>> 16
      this.#found[4 * i + 2] = word >>> 8
      this.#found[4 * i + 3] = word
    }
  }
}
