import test from 'node:test';
import { createHash } from 'node:crypto';
import { inspect } from 'node:util';

const rawSeed = process.env.PROPERTY_SEED ?? '20261209';
export const seed = Number(rawSeed);
if (!/^\d+$/.test(rawSeed) || !Number.isSafeInteger(seed) || seed > 0xffffffff) {
  throw new Error('PROPERTY_SEED must be an unsigned 32-bit decimal integer');
}

function randomFor(name, index) {
  // Each case can be replayed independently of test order and earlier draws.
  let state = createHash('sha256').update(JSON.stringify([seed, name, index])).digest().readUInt32LE();
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  }
  function int(min, max) {
    const range = max - min + 1;
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || range < 1 || range > 0x100000000) {
      throw new RangeError('Invalid integer range ' + min + '..' + max);
    }
    const limit = 0x100000000 - (0x100000000 % range);
    let draw;
    do { draw = next(); } while (draw >= limit);
    return min + draw % range;
  }
  return {
    int,
    bool: () => int(0, 1) === 1,
    pick: items => items[int(0, items.length - 1)],
    shuffle(items) {
      const result = [...items];
      for (let i = result.length - 1; i > 0; i--) {
        const j = int(0, i);
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    },
  };
}

export function property(name, generate, check, { runs = 64, examples = [] } = {}) {
  if (!Number.isSafeInteger(runs) || runs < 1) throw new RangeError('runs must be positive');
  test(name, async () => {
    for (let i = -examples.length; i < runs; i++) {
      let value;
      try {
        value = i < 0 ? examples[i + examples.length] : generate(randomFor(name, i), i);
        await check(value, i);
      } catch (cause) {
        const sample = inspect(value, {depth: 8, maxArrayLength: 80, maxStringLength: 1000});
        throw new Error(name + ' | PROPERTY_SEED=' + seed + ' | case=' + i + '\n' + sample + '\n' + (cause?.message ?? cause), {cause});
      }
    }
  });
}
