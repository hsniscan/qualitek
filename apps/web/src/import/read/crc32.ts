// The checksum of zip. Four bytes in a step: a large sheet has hundreds of megabytes.
const TABLES = Array.from({ length: 4 }, () => new Uint32Array(256))
const [T0, T1, T2, T3] = TABLES as [Uint32Array, Uint32Array, Uint32Array, Uint32Array]
for (let i = 0; i < 256; i++) {
  let c = i
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  T0[i] = c
}
for (let i = 0; i < 256; i++) {
  for (let t = 1; t < 4; t++) {
    const before = TABLES[t - 1]?.[i] ?? 0
    const table = TABLES[t]
    if (table) table[i] = (before >>> 8) ^ (T0[before & 255] ?? 0)
  }
}

/** Continues `crc`, which is 0 for the first part of the data. */
export function crc32(data: Uint8Array, crc = 0): number {
  let c = ~crc
  let i = 0
  const whole = data.length - (data.length % 4)
  /* eslint-disable @typescript-eslint/no-non-null-assertion -- every index is below 256 or the length */
  for (; i < whole; i += 4) {
    c ^= data[i]! | (data[i + 1]! << 8) | (data[i + 2]! << 16) | (data[i + 3]! << 24)
    c = T3[c & 255]! ^ T2[(c >>> 8) & 255]! ^ T1[(c >>> 16) & 255]! ^ T0[c >>> 24]!
  }
  for (; i < data.length; i++) c = (c >>> 8) ^ T0[(c ^ data[i]!) & 255]!
  /* eslint-enable @typescript-eslint/no-non-null-assertion */
  return ~c >>> 0
}
