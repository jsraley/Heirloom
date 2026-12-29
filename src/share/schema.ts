/**
 * The layout of both payloads, written once for encoding and decoding (see
 * coder.ts). Changing anything here changes the wire format: bump WIRE_VERSION
 * in index.ts and keep a way to read the old one.
 *
 * Call with the payload to encode it, or with undefined to decode one.
 */
import {
  MAX_LINEAGE,
  type CuttingPayload,
  type Flower,
  type Genes,
  type Leaf,
  type LineageEntry,
  type PlantState,
  type ShowcasePayload,
  type StemNode,
  type VariegationPattern,
} from '../core';
import { fromBase64Url, toBase64Url } from './bytes';
import { Coder, MalformedError, Model } from './coder';

/**
 * Steps per unit for every quantised value. Rounding error is at most half a
 * step. plantedAt is rounded to a whole millisecond.
 */
export const SCALE = {
  /** Genes and plant condition, 0..1. */
  unit: 255,
  /** Per-leaf and per-flower values, 0..1. */
  detail: 31,
  /** Stem segment angle, radians. */
  stemAngle: 64,
  /** Leaf angle, radians. */
  leafAngle: 32,
  /** Segment length, cm. */
  length: 20,
  /** Segment thickness, cm. */
  thickness: 100,
  /** When a node or flower formed, hours. */
  born: 4,
  budPressure: 16,
  rootFullness: 1000,
  ageHours: 100,
  hoursUnattended: 100,
} as const;

/** Sizes the decoder accepts. The encoder refuses anything beyond them. */
export const LIMITS = { nodes: 2000, stringBytes: 512, mutations: 32 } as const;

const PATTERNS: readonly VariegationPattern[] = [
  'none',
  'speckled',
  'marbled',
  'edged',
  'sectoral',
];
const BUDS: readonly StemNode['bud'][] = ['tip', 'dormant', 'spent'];
/** Ids from core's generator: 12 base64url characters, which are exactly 9 bytes. */
const PACKED_ID = /^[A-Za-z0-9_-]{12}$/;
const MAX_INT = 2 ** 50;

const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const quantize = (value: number, scale: number): number => {
  const q = Math.round(value * scale);
  return Number.isNaN(q) ? 0 : Math.max(-MAX_INT, Math.min(MAX_INT, q));
};
const clampQ = (value: number | undefined, scale: number): number =>
  Math.max(0, Math.min(scale, quantize(value ?? 0, scale)));

/** Lets the byte model expect lower case inside a word, capitals after a space. */
const byteClass = (byte: number): string =>
  byte === 32 || byte === 45 ? 'start' : byte >= 97 && byte <= 122 ? 'lower' : 'other';

/** One adaptive model per field, created on first use. */
class Session {
  private readonly models = new Map<string, Model>();
  /** Strings already coded, so repeats (the same grower) cost a few bits. */
  private readonly strings: string[] = [];
  /** Ids already coded (packed or not), so a repeated grower id costs a few bits. */
  private readonly ids: string[] = [];

  constructor(readonly c: Coder) {}

  m(name: string): Model {
    let model = this.models.get(name);
    if (!model) this.models.set(name, (model = new Model()));
    return model;
  }

  uint(name: string, value: number | undefined): number {
    return this.c.uint(this.m(name), Math.max(0, quantize(value ?? 0, 1)));
  }

  count(name: string, value: number | undefined, max: number): number {
    if (value !== undefined && value > max) throw new RangeError(`share: too many ${name}`);
    const n = this.uint(name, value);
    if (n > max) throw new MalformedError(`too many ${name}`);
    return n;
  }

  flag(name: string, value: boolean | undefined, context = 0): boolean {
    return this.c.flag(this.m(name), value ?? false, context);
  }

  /** A value in 0..1. */
  unit(value: number | undefined): number {
    return this.c.raw(8, clampQ(value, SCALE.unit)) / SCALE.unit;
  }

  /** A value in 0..1 at leaf precision, with a learned distribution. */
  detail(name: string, value: number | undefined): number {
    return this.c.tree(this.m(name), 5, clampQ(value, SCALE.detail)) / SCALE.detail;
  }

  signed(name: string, value: number | undefined, scale: number): number {
    return this.c.int(this.m(name), quantize(value ?? 0, scale)) / scale;
  }

  oneOf<T>(name: string, options: readonly T[], value: T | undefined): T {
    const index = value === undefined ? 0 : options.indexOf(value);
    if (index < 0) throw new RangeError(`share: unknown ${name} "${String(value)}"`);
    const out = options[this.c.tree(this.m(name), 3, index)];
    if (out === undefined) throw new MalformedError(`unknown ${name}`);
    return out;
  }

  string(value: string | undefined): string {
    const seen = value === undefined ? -1 : this.strings.indexOf(value);
    if (this.flag('string.repeat', seen >= 0)) {
      const out = this.strings[this.uint('string.index', seen)];
      if (out === undefined) throw new MalformedError('bad string reference');
      return out;
    }
    const bytes = utf8.encode(value ?? '');
    const length = this.count('string bytes', bytes.length, LIMITS.stringBytes);
    const read = new Uint8Array(length);
    let context = 'start';
    for (let i = 0; i < length; i++) {
      const byte = this.c.tree(this.m(`string.${context}`), 8, bytes[i] ?? 0);
      read[i] = byte;
      context = byteClass(byte);
    }
    const out = utf8Decoder.decode(read);
    this.strings.push(out);
    return out;
  }

  id(value: string | undefined): string {
    // Checked before packing: real ids are packable, and the same grower id
    // repeats down a lineage.
    const seen = value === undefined ? -1 : this.ids.indexOf(value);
    if (this.flag('id.repeat', seen >= 0)) {
      const out = this.ids[this.uint('id.index', seen)];
      if (out === undefined) throw new MalformedError('bad id reference');
      return out;
    }
    const packable = value !== undefined && PACKED_ID.test(value);
    const out = this.flag('id.packed', packable)
      ? toBase64Url(
          Uint8Array.from({ length: 9 }, (_, i) =>
            this.c.raw(8, ((packable && fromBase64Url(value)) || new Uint8Array(9))[i] ?? 0),
          ),
        )
      : this.string(value);
    this.ids.push(out);
    return out;
  }

  list<T>(name: string, items: T[] | undefined, max: number, item: (value?: T) => T): T[] {
    const length = this.count(name, items?.length, max);
    const out: T[] = [];
    for (let i = 0; i < length; i++) out.push(item(items?.[i]));
    return out;
  }
}

function genes(s: Session, g: Genes | undefined): Genes {
  const seed = s.c.raw(32, g?.seed ?? 0);
  const leafShape = s.unit(g?.leafShape);
  const leafSize = s.unit(g?.leafSize);
  const leafHue = s.unit(g?.leafHue);
  const leafSaturation = s.unit(g?.leafSaturation);
  const leafLightness = s.unit(g?.leafLightness);
  const pattern = s.oneOf('pattern', PATTERNS, g?.variegation.pattern);
  const amount = pattern === 'none' ? 0 : s.unit(g?.variegation.amount);
  const bushiness = s.unit(g?.bushiness);
  const branching = s.unit(g?.branching);
  const phototropism = s.unit(g?.phototropism);
  const mutations = s.list('mutations', g?.mutations, LIMITS.mutations, (m) => s.string(m));
  return {
    seed,
    leafShape,
    leafSize,
    leafHue,
    leafSaturation,
    leafLightness,
    variegation: { pattern, amount },
    bushiness,
    branching,
    phototropism,
    mutations,
  };
}

function lineage(s: Session, entries: LineageEntry[] | undefined): LineageEntry[] {
  return s.list('ancestors', entries, MAX_LINEAGE, (e) => ({
    plantId: s.id(e?.plantId),
    plantName: s.string(e?.plantName),
    growerId: s.id(e?.growerId),
    growerName: s.string(e?.growerName),
  }));
}

/** What later nodes are predicted from. All quantised, so both directions agree. */
interface Seen {
  thickness: number;
  born: number;
  side: number;
}

function nodes(s: Session, list: StemNode[] | undefined): StemNode[] {
  const seen = new Map<number, Seen>();
  let previousId = -1;
  let previous: Seen = { thickness: 0, born: 0, side: 1 };
  let lengthSum = 0;
  let lengthCount = 0;

  return s.list('nodes', list, LIMITS.nodes, (n) => {
    if (n && (!Number.isInteger(n.id) || (n.parent !== null && !Number.isInteger(n.parent)))) {
      throw new RangeError(`share: node ids must be whole numbers, got ${n.id} / ${n.parent}`);
    }
    // Ids usually count up, and a parent is usually the node just before.
    const id = previousId + 1 + s.c.int(s.m('node.id'), n ? n.id - previousId - 1 : 0);
    const parent = s.flag('node.hasParent', n !== undefined && n.parent !== null)
      ? id - 1 - s.c.int(s.m('node.parent'), n ? id - 1 - (n.parent ?? 0) : 0)
      : null;
    const from = (parent === null ? undefined : seen.get(parent)) ?? previous;

    const angle = s.signed('node.angle', n?.angle, SCALE.stemAngle);

    const mean = lengthCount === 0 ? 0 : Math.round(lengthSum / lengthCount);
    const qLength =
      mean + s.c.int(s.m('node.length'), n ? quantize(n.length, SCALE.length) - mean : 0);
    if (parent !== null) {
      lengthSum += qLength;
      lengthCount++;
    }

    // At least one step, because a valid plant's thickness is above zero.
    const qThickness =
      from.thickness +
      s.c.int(
        s.m('node.thickness'),
        n ? Math.max(1, quantize(n.thickness, SCALE.thickness)) - from.thickness : 0,
      );
    const qBorn =
      from.born +
      s.c.int(s.m('node.born'), n ? quantize(n.bornAtHours, SCALE.born) - from.born : 0);

    let side = from.side;
    let leaf: Leaf | null = null;
    if (s.flag('node.hasLeaf', !!n?.leaf)) {
      const l = n?.leaf ?? undefined;
      // Leaves usually alternate sides.
      if (!s.flag('leaf.sameSide', l !== undefined && l.side === from.side)) side = -from.side;
      else side = from.side;
      leaf = {
        side: side === 1 ? 1 : -1,
        size: s.detail('leaf.size', l?.size),
        angle: s.signed('leaf.angle', l?.angle, SCALE.leafAngle),
        health: s.detail('leaf.health', l?.health),
        yellowing: s.detail('leaf.yellowing', l?.yellowing),
        scorch: s.detail('leaf.scorch', l?.scorch),
      };
    }

    let flower: Flower | null = null;
    if (s.flag('node.hasFlower', !!n?.flower)) {
      const f = n?.flower ?? undefined;
      flower = {
        openness: s.detail('flower.openness', f?.openness),
        bornAtHours:
          (qBorn +
            s.c.int(s.m('flower.born'), f ? quantize(f.bornAtHours, SCALE.born) - qBorn : 0)) /
          SCALE.born,
      };
    }

    const bud = s.oneOf('bud', BUDS, n?.bud);
    // Tips and spent buds have usually built up none, so they get their own model.
    const budPressure = s.signed(`budPressure.${bud}`, n?.budPressure, SCALE.budPressure);

    previousId = id;
    previous = { thickness: qThickness, born: qBorn, side };
    seen.set(id, previous);
    return {
      id,
      parent,
      angle,
      length: qLength / SCALE.length,
      thickness: qThickness / SCALE.thickness,
      bornAtHours: qBorn / SCALE.born,
      leaf,
      flower,
      bud,
      budPressure,
    };
  });
}

function plant(s: Session, p: PlantState | undefined): PlantState {
  const formatVersion = s.uint('formatVersion', p?.formatVersion);
  const id = s.id(p?.id);
  const name = s.string(p?.name);
  const speciesId = s.string(p?.speciesId);
  const plantGenes = genes(s, p?.genes);
  // Whole milliseconds. The low bits are noise, so this costs about 6 bytes.
  const plantedAt = s.c.int(s.m('plantedAt'), quantize(p?.plantedAt ?? 0, 1));
  const ageHours = s.signed('ageHours', p?.ageHours, SCALE.ageHours);
  const c = p?.condition;
  const condition = {
    soilMoisture: s.unit(c?.soilMoisture),
    lightExposure: s.unit(c?.lightExposure),
    turgor: s.unit(c?.turgor),
    vigor: s.unit(c?.vigor),
    stress: {
      drought: s.unit(c?.stress.drought),
      overwater: s.unit(c?.stress.overwater),
      lowLight: s.unit(c?.stress.lowLight),
      highLight: s.unit(c?.stress.highLight),
      rootBound: s.unit(c?.stress.rootBound),
    },
    hoursUnattended: s.signed('hoursUnattended', c?.hoursUnattended, SCALE.hoursUnattended),
    dormant: s.flag('dormant', c?.dormant),
  };
  const pot = {
    size: s.uint('pot.size', p?.pot.size),
    facing: s.flag('pot.facing', p?.pot.facing === 1) ? (1 as const) : (-1 as const),
  };
  const flowering = {
    progress: s.unit(p?.flowering.progress),
    bloomCount: s.uint('bloomCount', p?.flowering.bloomCount),
  };
  const growerId = s.id(p?.growerId);
  const growerName = s.string(p?.growerName);
  const generation = s.uint('generation', p?.generation);
  const ancestors = lineage(s, p?.lineage);
  const structure = {
    nextNodeId: s.uint('nextNodeId', p?.structure.nextNodeId),
    rootFullness: s.signed('rootFullness', p?.structure.rootFullness, SCALE.rootFullness),
    nodes: nodes(s, p?.structure.nodes),
  };
  return {
    formatVersion,
    id,
    name,
    speciesId,
    genes: plantGenes,
    plantedAt,
    ageHours,
    structure,
    condition,
    pot,
    flowering,
    growerId,
    growerName,
    generation,
    lineage: ancestors,
  };
}

export function cuttingLayout(c: Coder, p: CuttingPayload | undefined): CuttingPayload {
  const s = new Session(c);
  return {
    formatVersion: s.uint('formatVersion', p?.formatVersion),
    speciesId: s.string(p?.speciesId),
    genes: genes(s, p?.genes),
    generation: s.uint('generation', p?.generation),
    lineage: lineage(s, p?.lineage),
  };
}

export function showcaseLayout(c: Coder, p: ShowcasePayload | undefined): ShowcasePayload {
  const s = new Session(c);
  return {
    formatVersion: s.uint('formatVersion', p?.formatVersion),
    plant: plant(s, p?.plant),
  };
}
