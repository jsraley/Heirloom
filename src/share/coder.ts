/**
 * A small synchronous compressor: an adaptive binary range coder (the scheme
 * LZMA uses). CompressionStream is async and the codec signatures are not.
 *
 * Encoder and Decoder share one interface so each payload layout is written
 * once (schema.ts): every call takes the value to write and returns the value.
 * The Encoder returns what it was given; the Decoder ignores it and returns
 * what it read.
 */

/** Thrown while decoding bytes that do not describe a payload. */
export class MalformedError extends Error {}

const PROB_BITS = 11;
const PROB_ONE = 1 << PROB_BITS;
/**
 * How fast a context adapts: quickly on its first bits (payloads are small, so
 * there is little to learn from), then as steadily as LZMA.
 */
const FIRST_ADAPT = 1;
const LAST_ADAPT = 5;
const TOP = 2 ** 24;

/** Adaptive probabilities, one per context. */
export class Model {
  private readonly states = new Map<number, { p: number; adapt: number }>();

  get(context: number): number {
    return this.states.get(context)?.p ?? PROB_ONE / 2;
  }

  update(context: number, bit: number): void {
    let state = this.states.get(context);
    if (!state) this.states.set(context, (state = { p: PROB_ONE / 2, adapt: FIRST_ADAPT }));
    const { p, adapt } = state;
    const next = bit ? p - (p >> adapt) : p + ((PROB_ONE - p) >> adapt);
    state.p = Math.max(1, Math.min(PROB_ONE - 1, next));
    if (adapt < LAST_ADAPT) state.adapt++;
  }
}

export abstract class Coder {
  /** Code one bit with an adaptive probability. */
  abstract bit(model: Model, context: number, value: number): number;
  /** Code one incompressible bit. */
  abstract rawBit(value: number): number;

  flag(model: Model, value: boolean, context = 0): boolean {
    return this.bit(model, context, value ? 1 : 0) === 1;
  }

  /** An incompressible unsigned integer of up to 53 bits, high bit first. */
  raw(bits: number, value: number): number {
    checkWritable(value, 2 ** bits - 1);
    let out = 0;
    for (let i = bits - 1; i >= 0; i--) out = out * 2 + this.rawBit(Math.floor(value / 2 ** i) % 2);
    return out;
  }

  /** A fixed-width symbol whose distribution is learned (a binary tree of contexts). */
  tree(model: Model, bits: number, value: number): number {
    let node = 1;
    for (let i = bits - 1; i >= 0; i--) node = node * 2 + this.bit(model, node, (value >> i) & 1);
    return node - (1 << bits);
  }

  /**
   * An unsigned integer of any size: its bit length, then the bits below the
   * leading one. The high bits are modelled, the noisy low bits less so.
   */
  uint(model: Model, value: number): number {
    checkWritable(value, 2 ** MAX_UINT_BITS - 1);
    let length = 0;
    while (2 ** length <= value) length++;
    length = this.tree(model, 6, length);
    if (length > MAX_UINT_BITS) throw new MalformedError('integer too large');
    if (length === 0) return 0;
    let out = 1;
    for (let i = length - 2; i >= 0; i--) {
      const bit = Math.floor(value / 2 ** i) % 2;
      const modelled = length - 2 - i < 8;
      // Contexts below 64 belong to the length tree.
      out = out * 2 + (modelled ? this.bit(model, length * 512 + out, bit) : this.rawBit(bit));
    }
    return out;
  }

  /** A signed integer, zigzag mapped so small magnitudes stay cheap. */
  int(model: Model, value: number): number {
    const z = this.uint(model, value >= 0 ? value * 2 : -value * 2 - 1);
    return z % 2 === 0 ? z / 2 : -(z + 1) / 2;
  }
}

const MAX_UINT_BITS = 52;

/**
 * Values handed to the coder must be whole numbers in range. Without this a
 * NaN would silently become 0 and Infinity would loop forever. The Decoder is
 * always handed placeholders (0), so this only ever fires while encoding, and
 * encoding is allowed to throw RangeError.
 */
function checkWritable(value: number, max: number): void {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`share: cannot encode ${value} (expected a whole number 0..${max})`);
  }
}

export class Encoder extends Coder {
  private readonly out: number[] = [];
  private low = 0;
  private range = 0xffffffff;
  private cache = 0;
  private pending = 1;

  bit(model: Model, context: number, value: number): number {
    const bound = (this.range >>> PROB_BITS) * model.get(context);
    if (value) {
      this.low += bound;
      this.range -= bound;
    } else {
      this.range = bound;
    }
    model.update(context, value);
    this.normalize();
    return value;
  }

  rawBit(value: number): number {
    this.range >>>= 1;
    if (value) this.low += this.range;
    this.normalize();
    return value;
  }

  finish(): Uint8Array {
    for (let i = 0; i < 5; i++) this.shiftLow();
    // The first byte is always 0, and the decoder reads 0 past the end.
    let end = this.out.length;
    while (end > 1 && this.out[end - 1] === 0) end--;
    return Uint8Array.from(this.out.slice(1, end));
  }

  private normalize(): void {
    while (this.range < TOP) {
      this.range *= 256;
      this.shiftLow();
    }
  }

  private shiftLow(): void {
    if (this.low < 0xff000000 || this.low >= 2 ** 32) {
      const carry = this.low >= 2 ** 32 ? 1 : 0;
      let byte = this.cache;
      for (; this.pending > 0; this.pending--) {
        this.out.push((byte + carry) & 255);
        byte = 255;
      }
      this.cache = Math.floor(this.low / TOP) & 255;
    }
    this.pending++;
    this.low = (this.low % TOP) * 256;
  }
}

export class Decoder extends Coder {
  private at = 0;
  private code = 0;
  private range = 0xffffffff;

  constructor(private readonly bytes: Uint8Array) {
    super();
    for (let i = 0; i < 4; i++) this.code = this.code * 256 + this.next();
  }

  bit(model: Model, context: number): number {
    const bound = (this.range >>> PROB_BITS) * model.get(context);
    let value = 0;
    if (this.code < bound) {
      this.range = bound;
    } else {
      value = 1;
      this.code -= bound;
      this.range -= bound;
    }
    model.update(context, value);
    this.normalize();
    return value;
  }

  rawBit(): number {
    this.range >>>= 1;
    let value = 0;
    if (this.code >= this.range) {
      value = 1;
      this.code -= this.range;
    }
    this.normalize();
    return value;
  }

  private next(): number {
    return this.bytes[this.at++] ?? 0;
  }

  private normalize(): void {
    while (this.range < TOP) {
      this.range *= 256;
      this.code = (this.code * 256 + this.next()) % 2 ** 32;
    }
  }
}
