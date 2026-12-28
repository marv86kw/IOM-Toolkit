// Seed-compatible with Python random.Random for unsigned 32-bit seeds.
// This lets tests compare complete runs, including the sequence of block rolls.
export class Rolls {
  constructor(seed) {
    const a = (this.words = new Uint32Array(624))
    a[0] = 19650218
    for (let i = 1; i < 624; ++i) a[i] = Math.imul(1812433253, a[i - 1] ^ (a[i - 1] >>> 30)) + i
    let i = 1
    for (const [length, factor] of [
      [624, 1664525],
      [623, 1566083941],
    ]) {
      for (let j = 0; j < length; j++) {
        a[i] =
          (a[i] ^ Math.imul(a[i - 1] ^ (a[i - 1] >>> 30), factor)) +
          (length === 624 ? seed >>> 0 : -i)
        if (++i === 624) {
          a[0] = a[623]
          i = 1
        }
      }
    }
    a[0] = 0x80000000
    this.index = 624
  }
  word() {
    const a = this.words
    if (this.index === 624) {
      for (let i = 0; i < 624; ++i) {
        const x = (a[i] & 0x80000000) | (a[(i + 1) % 624] & 0x7fffffff)
        a[i] = a[(i + 397) % 624] ^ (x >>> 1) ^ (x & 1 ? 0x9908b0df : 0)
      }
      this.index = 0
    }
    let y = a[this.index++]
    y ^= y >>> 11
    y ^= (y << 7) & 0x9d2c5680
    y ^= (y << 15) & 0xefc60000
    return (y ^ (y >>> 18)) >>> 0
  }
  next() {
    return ((this.word() >>> 5) * 67108864 + (this.word() >>> 6)) / 9007199254740992
  }
  oneIn(n) {
    const shift = Math.clz32(n)
    let k
    do {
      k = this.word() >>> shift
    } while (k >= n)
    return k === 0
  }
}
