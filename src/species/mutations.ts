import { clamp01, type Genes, type Rng, type VariegationPattern } from '../core';

/** A rare mutation: what it needs to be visible, and what it does to the genes. */
interface RareMutation {
  /** False when the plant already looks like this, so nothing would be seen. */
  visibleOn(genes: Genes): boolean;
  /** The changed genes. Does not add the tag, and does not modify the input. */
  apply(genes: Genes, random: Rng): Genes;
}

export type PatternedVariegation = Exclude<VariegationPattern, 'none'>;

export const VARIEGATION_PATTERNS: readonly PatternedVariegation[] = [
  'speckled',
  'marbled',
  'edged',
  'sectoral',
];

/** The smallest gene change a player can be expected to notice. */
export const MIN_VISIBLE_CHANGE = 0.3;

/** A pushed gene lands this close to its end of the range. */
const END_SPREAD = 0.1;

/** A mutation that pushes one gene to one end of its range. */
function push(
  gene: 'leafShape' | 'leafSize' | 'leafHue' | 'leafLightness' | 'bushiness',
  end: 0 | 1,
): RareMutation {
  return {
    visibleOn: (genes) => Math.abs(end - genes[gene]) >= MIN_VISIBLE_CHANGE + END_SPREAD,
    apply: (genes, random) => ({
      ...genes,
      [gene]: clamp01(end === 1 ? random.range(1 - END_SPREAD, 1) : random.range(0, END_SPREAD)),
    }),
  };
}

/** Applies several mutations together; visible if any of them would be. */
function combine(...parts: RareMutation[]): RareMutation {
  return {
    visibleOn: (genes) => parts.some((part) => part.visibleOn(genes)),
    apply: (genes, random) => parts.reduce((g, part) => part.apply(g, random), genes),
  };
}

/**
 * Every rare mutation tag the game knows. A species lists the ones it can roll
 * in mutation.rare. Tags are stored on plants and in links: never rename one.
 */
export const RARE_MUTATIONS: ReadonlyMap<string, RareMutation> = new Map<string, RareMutation>([
  [
    'variegated-sport',
    {
      // Always visible: a patterned parent switches to a different pattern.
      visibleOn: () => true,
      apply: (genes, random) => ({
        ...genes,
        variegation: {
          pattern: random.pick(VARIEGATION_PATTERNS.filter((p) => p !== genes.variegation.pattern)),
          amount: random.range(0.45, 0.85),
        },
      }),
    },
  ],
  ['lance-leaf', push('leafShape', 1)],
  ['golden-flush', combine(push('leafHue', 0), push('leafLightness', 1))],
  ['giant-leaf', push('leafSize', 1)],
  ['compact-form', push('bushiness', 1)],
]);
