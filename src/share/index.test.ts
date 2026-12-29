import { describe, expect, it } from 'vitest';
import {
  FORMAT_VERSION,
  MAX_LINEAGE,
  rng,
  validatePlant,
  type CuttingPayload,
  type DecodeResult,
  type PlantState,
  type ShowcasePayload,
} from '../core';
import { allFixtures, fixtureGenes, healthy, largest } from '../core/fixtures';
import { crc32, fromBase64Url, toBase64Url } from './bytes';
import {
  buildShareUrl,
  decodeCutting,
  decodeShowcase,
  encodeCutting,
  encodeShowcase,
  parseShareHash,
} from './index';
import { LIMITS, SCALE } from './schema';

const SITE = 'https://jsraley.github.io/Heirloom/';

const showcase = (plant: PlantState): ShowcasePayload => ({
  formatVersion: FORMAT_VERSION,
  plant,
});

const cutting = (ancestors: number, over: Partial<CuttingPayload> = {}): CuttingPayload => ({
  formatVersion: FORMAT_VERSION,
  speciesId: 'trailing-vine',
  genes: fixtureGenes,
  generation: ancestors,
  lineage: largest.lineage.slice(0, ancestors),
  ...over,
});

function value<T>(result: DecodeResult<T>): T {
  if (!result.ok) throw new Error(`decode failed: ${result.error}`);
  return result.value;
}

const roundTrip = (plant: PlantState): PlantState =>
  value(decodeShowcase(encodeShowcase(showcase(plant)))).plant;

function expectClose(actual: number, expected: number, scale: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(0.5 / scale + 1e-9);
}

/** Exact where the format promises exact, within half a step everywhere else. */
function expectSamePlant(actual: PlantState, expected: PlantState) {
  const exact = (p: PlantState) => ({
    formatVersion: p.formatVersion,
    id: p.id,
    name: p.name,
    speciesId: p.speciesId,
    seed: p.genes.seed,
    pattern: p.genes.variegation.pattern,
    mutations: p.genes.mutations,
    pot: p.pot,
    bloomCount: p.flowering.bloomCount,
    dormant: p.condition.dormant,
    growerId: p.growerId,
    growerName: p.growerName,
    generation: p.generation,
    lineage: p.lineage,
    nextNodeId: p.structure.nextNodeId,
    nodes: p.structure.nodes.map((n) => ({
      id: n.id,
      parent: n.parent,
      bud: n.bud,
      side: n.leaf?.side,
      hasLeaf: n.leaf !== null,
      hasFlower: n.flower !== null,
    })),
  });
  expect(exact(actual)).toEqual(exact(expected));

  const g = actual.genes;
  for (const k of [
    'leafShape',
    'leafSize',
    'leafHue',
    'leafSaturation',
    'leafLightness',
    'bushiness',
    'branching',
    'phototropism',
  ] as const) {
    expectClose(g[k], expected.genes[k], SCALE.unit);
  }
  expectClose(g.variegation.amount, expected.genes.variegation.amount, SCALE.unit);
  const c = actual.condition;
  for (const k of ['soilMoisture', 'lightExposure', 'turgor', 'vigor'] as const) {
    expectClose(c[k], expected.condition[k], SCALE.unit);
  }
  for (const [k, v] of Object.entries(c.stress)) {
    expectClose(v, expected.condition.stress[k as keyof typeof c.stress], SCALE.unit);
  }
  expectClose(c.hoursUnattended, expected.condition.hoursUnattended, SCALE.hoursUnattended);
  expectClose(actual.flowering.progress, expected.flowering.progress, SCALE.unit);
  expectClose(actual.plantedAt, expected.plantedAt, 1);
  expectClose(actual.ageHours, expected.ageHours, SCALE.ageHours);
  expectClose(actual.structure.rootFullness, expected.structure.rootFullness, SCALE.rootFullness);

  actual.structure.nodes.forEach((n, i) => {
    const e = expected.structure.nodes[i]!;
    expectClose(n.angle, e.angle, SCALE.stemAngle);
    expectClose(n.length, e.length, SCALE.length);
    // Thickness below one step rounds up to it, to stay above zero.
    expect(Math.abs(n.thickness - e.thickness)).toBeLessThanOrEqual(1 / SCALE.thickness);
    expectClose(n.bornAtHours, e.bornAtHours, SCALE.born);
    expectClose(n.budPressure, e.budPressure, SCALE.budPressure);
    if (n.leaf && e.leaf) {
      expectClose(n.leaf.angle, e.leaf.angle, SCALE.leafAngle);
      for (const k of ['size', 'health', 'yellowing', 'scorch'] as const) {
        expectClose(n.leaf[k], e.leaf[k], SCALE.detail);
      }
    }
    if (n.flower && e.flower) {
      expectClose(n.flower.openness, e.flower.openness, SCALE.detail);
      expectClose(n.flower.bornAtHours, e.flower.bornAtHours, SCALE.born);
    }
  });
}

/** Every continuous value made noisy, as a long-running sim would leave it. */
function noisy(plant: PlantState, seed: number): PlantState {
  const r = rng(seed);
  const p = structuredClone(plant);
  p.ageHours += r.next();
  for (const n of p.structure.nodes) {
    n.angle += r.range(-0.6, 0.6);
    n.length *= r.range(0.5, 1.5);
    n.thickness *= r.range(0.7, 1.3);
    n.bornAtHours = r.range(0, p.ageHours);
    n.budPressure = r.range(0, 5);
    if (!n.leaf) continue;
    n.leaf.angle += r.range(-0.5, 0.5);
    n.leaf.size = r.next();
    n.leaf.health = r.next();
    n.leaf.yellowing = r.next();
    n.leaf.scorch = r.next();
  }
  return p;
}

describe('showcase round trip', () => {
  it.each(Object.entries(allFixtures))('%s', (_name, plant) => {
    const out = roundTrip(plant);
    expect(validatePlant(out)).toEqual([]);
    expectSamePlant(out, plant);
  });

  it('holds for noisy values', () => {
    for (let seed = 0; seed < 5; seed++) {
      const plant = noisy(largest, seed);
      expectSamePlant(roundTrip(plant), plant);
    }
  });

  it('does not drift when re-shared', () => {
    const once = roundTrip(noisy(largest, 9));
    expect(roundTrip(once)).toEqual(once);
  });

  it('keeps hoursUnattended, including very long neglect', () => {
    // A dormant plant always has hoursUnattended > 0 (see PlantCondition).
    expect(roundTrip(healthy).condition.hoursUnattended).toBe(healthy.condition.hoursUnattended);
    for (const hours of [0.01, 47.99, 48.01, 100_000.25]) {
      const plant = structuredClone(allFixtures.dormant);
      plant.condition.hoursUnattended = hours;
      expect(roundTrip(plant).condition.hoursUnattended).toBe(hours);
    }
  });

  it('keeps budPressure', () => {
    const plant = structuredClone(allFixtures.healthy);
    plant.structure.nodes[3]!.budPressure = 2.5;
    expect(roundTrip(plant).structure.nodes[3]!.budPressure).toBe(2.5);
  });

  it('keeps nodes in any order, with gaps left by pruning', () => {
    const plant = structuredClone(allFixtures.healthy);
    const nodes = plant.structure.nodes.filter((n) => n.id <= 20);
    nodes.reverse();
    nodes.forEach((n) => {
      n.id = n.id * 7 + 100;
      if (n.parent !== null) n.parent = n.parent * 7 + 100;
    });
    plant.structure = { ...plant.structure, nodes, nextNodeId: 1000 };
    expectSamePlant(roundTrip(plant), plant);
  });

  it('keeps strings exactly, including non-ASCII and unusual ids', () => {
    const plant: PlantState = {
      ...structuredClone(allFixtures.flowering),
      id: 'short',
      name: '\ufeffMonstéra 🌿 — 植物 \u0000',
      speciesId: 'пример',
      growerId: '',
      growerName: 'Zoë 👩‍🌾',
      genes: { ...fixtureGenes, mutations: ['ünusual', 'ünusual'] },
    };
    expectSamePlant(roundTrip(plant), plant);
  });

  it('keeps a root-bound plant root-bound, and a nearly root-bound one not', () => {
    for (const rootFullness of [0.999, 1, 1.7]) {
      const plant = structuredClone(allFixtures.healthy);
      plant.structure.rootFullness = rootFullness;
      expect(roundTrip(plant).structure.rootFullness).toBe(rootFullness);
    }
  });

  it('keeps very thin stems above zero', () => {
    const plant = structuredClone(allFixtures.healthy);
    plant.structure.nodes[2]!.thickness = 0.0001;
    expect(validatePlant(roundTrip(plant))).toEqual([]);
  });
});

describe('cutting round trip', () => {
  it.each(Object.entries(allFixtures))('%s', (_name, plant) => {
    const payload: CuttingPayload = {
      formatVersion: FORMAT_VERSION,
      speciesId: plant.speciesId,
      genes: plant.genes,
      generation: plant.generation,
      lineage: plant.lineage,
    };
    const out = value(decodeCutting(encodeCutting(payload)));
    expect({ ...out, genes: undefined }).toEqual({ ...payload, genes: undefined });
    expect(out.genes.seed).toBe(plant.genes.seed);
    expect(out.genes.mutations).toEqual(plant.genes.mutations);
    expect(out.genes.variegation.pattern).toBe(plant.genes.variegation.pattern);
    expectClose(out.genes.leafShape, plant.genes.leafShape, SCALE.unit);
  });

  it('keeps the extremes of genes and seed', () => {
    const genes = {
      ...fixtureGenes,
      seed: 0xffffffff,
      leafShape: 0,
      leafSize: 1,
      variegation: { pattern: 'sectoral' as const, amount: 1 },
    };
    const out = value(decodeCutting(encodeCutting(cutting(1, { genes })))).genes;
    expect(out).toMatchObject({ seed: 0xffffffff, leafShape: 0, leafSize: 1 });
    expect(out.variegation).toEqual(genes.variegation);
  });
});

describe('size budgets', () => {
  const link = (payload: CuttingPayload) => buildShareUrl(SITE, { kind: 'cutting', payload });

  it('fits the showcase of the largest plant in 2048 characters', () => {
    expect(encodeShowcase(showcase(largest)).length).toBeLessThanOrEqual(2048);
  });

  it('keeps a starter or first-generation cutting link under 200 characters', () => {
    expect(link(cutting(0)).length).toBeLessThan(200);
    expect(link(cutting(1)).length).toBeLessThan(200);
  });

  // Each ancestor adds two ids and two names, so a long ancestry cannot fit in
  // 200 characters. This pins the worst case so it does not quietly grow.
  it('bounds a cutting link with a full ancestry of long names', () => {
    expect(link(cutting(MAX_LINEAGE)).length).toBeLessThanOrEqual(620);
  });

  it('stores a repeated real (packable) grower id only once', () => {
    const own = largest.lineage.map((a) => ({ ...a, growerId: 'Ab3_x9QzLk2P', growerName: 'Sam' }));
    const repeated = encodeCutting(cutting(8, { lineage: own })).length;
    expect(repeated).toBeLessThan(encodeCutting(cutting(8)).length * 0.7);
    const decoded = decodeCutting(encodeCutting(cutting(8, { lineage: own })));
    expect(decoded.ok && decoded.value.lineage.every((a) => a.growerId === 'Ab3_x9QzLk2P')).toBe(
      true,
    );
  });

  it('stores a repeated grower only once', () => {
    const own = largest.lineage.map((a) => ({ ...a, growerId: 'me', growerName: 'Sam' }));
    const repeated = encodeCutting(cutting(8, { lineage: own })).length;
    expect(repeated).toBeLessThan(encodeCutting(cutting(8)).length * 0.7);
  });
});

/** Appends a fresh checksum, to reach the checks behind it. */
function seal(body: number[]): string {
  const bytes = new Uint8Array(body.length + 4);
  bytes.set(body);
  new DataView(bytes.buffer).setUint32(body.length, crc32(bytes.subarray(0, -4)));
  return toBase64Url(bytes);
}

const unseal = (text: string): number[] => [...fromBase64Url(text)!.subarray(0, -4)];

const codecs = [
  { name: 'cutting', text: encodeCutting(cutting(2)), decode: decodeCutting },
  {
    name: 'showcase',
    text: encodeShowcase(showcase(allFixtures.flowering)),
    decode: decodeShowcase,
  },
];

describe.each(codecs)('bad $name input', ({ text, decode }) => {
  it('is base64url', () => {
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each(['', 'A', 'AAAA', 'not a link!', 'ab+/=', '%%%%', 'A'.repeat(100_000)])(
    'calls %j.. malformed',
    (bad) => {
      expect(decode(bad)).toEqual({ ok: false, error: 'malformed' });
    },
  );

  it('detects every single flipped bit', () => {
    const bytes = fromBase64Url(text)!;
    for (let bit = 0; bit < bytes.length * 8; bit++) {
      const copy = bytes.slice();
      copy[bit >> 3]! ^= 1 << (bit & 7);
      expect(decode(toBase64Url(copy))).toEqual({ ok: false, error: 'corrupt' });
    }
  });

  it('rejects every truncation and any extension', () => {
    for (let length = 0; length < text.length; length++) {
      expect(decode(text.slice(0, length)).ok).toBe(false);
    }
    expect(decode(`${text}AA`).ok).toBe(false);
  });

  it('never throws on random bytes, even with a valid checksum', () => {
    const r = rng(5);
    const header = unseal(text).slice(0, 2);
    for (let i = 0; i < 1500; i++) {
      const junk = Array.from({ length: r.int(0, 120) }, () => r.int(0, 255));
      expect(() => decode(seal(junk))).not.toThrow();
      expect(() => decode(seal([...header, ...junk]))).not.toThrow();
      expect(() => decode(toBase64Url(Uint8Array.from(junk)))).not.toThrow();
    }
  });

  it('never throws on a damaged body with a valid checksum', () => {
    const r = rng(6);
    const body = unseal(text);
    for (let i = 0; i < 500; i++) {
      const copy = body.slice();
      copy[r.int(2, copy.length - 1)] = r.int(0, 255);
      expect(() => decode(seal(copy))).not.toThrow();
    }
  });

  it('reports a newer wire version', () => {
    const body = unseal(text);
    body[0] = 2;
    expect(decode(seal(body))).toEqual({ ok: false, error: 'unsupported-version' });
  });
});

describe('payload checks', () => {
  it('reports newer data versions', () => {
    const newer = FORMAT_VERSION + 1;
    const unsupported = { ok: false, error: 'unsupported-version' };
    expect(decodeCutting(encodeCutting(cutting(0, { formatVersion: newer })))).toEqual(unsupported);
    const plant = { ...allFixtures.healthy, formatVersion: newer };
    expect(decodeShowcase(encodeShowcase(showcase(plant)))).toEqual(unsupported);
  });

  it('keeps an older data version for the caller to migrate', () => {
    const out = value(decodeCutting(encodeCutting(cutting(0, { formatVersion: 0 }))));
    expect(out.formatVersion).toBe(0);
  });

  it('rejects a well-formed link to an invalid plant', () => {
    const plant = structuredClone(allFixtures.healthy);
    plant.structure.nodes[1]!.parent = 9999;
    expect(decodeShowcase(encodeShowcase(showcase(plant)))).toEqual({
      ok: false,
      error: 'malformed',
    });
  });

  it('does not read one kind of link as the other', () => {
    const malformed = { ok: false, error: 'malformed' };
    expect(decodeCutting(codecs[1]!.text)).toEqual(malformed);
    expect(decodeShowcase(codecs[0]!.text)).toEqual(malformed);
  });

  it('refuses to encode more than a link can be decoded with', () => {
    const tooMany = [...largest.lineage, largest.lineage[0]!];
    expect(() => encodeCutting(cutting(0, { lineage: tooMany }))).toThrow(RangeError);
    const long = { speciesId: 'x'.repeat(LIMITS.stringBytes + 1) };
    expect(() => encodeCutting(cutting(0, long))).toThrow(RangeError);
  });
});

describe('links', () => {
  it('builds and parses a cutting link', () => {
    const url = buildShareUrl(`${SITE}#old`, { kind: 'cutting', payload: cutting(1) });
    expect(url.startsWith(`${SITE}#c=`)).toBe(true);
    const link = parseShareHash(new URL(url).hash);
    expect(link?.kind).toBe('cutting');
    expect(link?.result.ok).toBe(true);
  });

  it('builds and parses a view link', () => {
    const payload = showcase(allFixtures.healthy);
    const url = buildShareUrl(SITE, { kind: 'showcase', payload });
    expect(url.startsWith(`${SITE}#v=`)).toBe(true);
    const link = parseShareHash(new URL(url).hash);
    expect(link?.kind).toBe('showcase');
    expect(link?.result.ok).toBe(true);
  });

  it.each(['', '#', '#about', '#x=abc', '#cv=abc', 'c', '#C=abc'])(
    'finds no share link in %j',
    (hash) => {
      expect(parseShareHash(hash)).toBeNull();
    },
  );

  it('reports a broken link rather than ignoring it', () => {
    expect(parseShareHash('#c=')).toEqual({
      kind: 'cutting',
      result: { ok: false, error: 'malformed' },
    });
    expect(parseShareHash('#v=%20nope')?.result.ok).toBe(false);
  });
});

describe('bad numbers while encoding', () => {
  const withNode = (change: (n: { id: number; parent: number | null }) => void) => {
    const plant = structuredClone(healthy);
    change(plant.structure.nodes[3]!);
    return { formatVersion: FORMAT_VERSION, plant };
  };

  it.each([
    ['an infinite node id', withNode((n) => (n.id = Infinity))],
    ['a NaN node id', withNode((n) => (n.id = NaN))],
    ['an infinite parent', withNode((n) => (n.parent = Infinity))],
    ['a fractional node id', withNode((n) => (n.id = 3.5))],
  ])('throws RangeError (instead of hanging or writing 0) for %s', (_name, payload) => {
    expect(() => encodeShowcase(payload)).toThrow(RangeError);
  });

  it('throws RangeError for a seed that is not a uint32', () => {
    for (const seed of [-1, 2 ** 32, NaN, 1.5]) {
      const genes = { ...healthy.genes, seed };
      expect(() => encodeCutting(cutting(0, { genes }))).toThrow(RangeError);
    }
  });
});
