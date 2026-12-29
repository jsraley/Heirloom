import { rng } from '../rng';
import {
  FORMAT_VERSION,
  MAX_LINEAGE,
  type Genes,
  type PlantCondition,
  type PlantState,
  type StemNode,
} from '../types';
import { fixtureSpecies } from './species';

/**
 * Hand-made plants covering every visible state, so the renderer, codec and
 * UI can be built and tested without the real sim. All deterministic.
 */

export const fixtureGenes: Genes = {
  seed: 1234567,
  leafShape: 0.2,
  leafSize: 0.5,
  leafHue: 0.5,
  leafSaturation: 0.5,
  leafLightness: 0.5,
  variegation: { pattern: 'none', amount: 0 },
  bushiness: 0.5,
  branching: 0.4,
  phototropism: 0.5,
  mutations: [],
};

const healthyCondition: PlantCondition = {
  soilMoisture: 0.55,
  lightExposure: 0.55,
  turgor: 1,
  vigor: 0.85,
  stress: { drought: 0, overwater: 0, lowLight: 0, highLight: 0, rootBound: 0 },
  hoursUnattended: 3,
  dormant: false,
};

interface VineOptions {
  /** Nodes on the main stem, not counting the root. */
  mainNodes: number;
  /** Side branches: from which main-stem node index, and how many nodes each. */
  branches?: { at: number; nodes: number }[];
  internode: number;
  /** Nodes at each tip whose leaves are still unfurling. */
  unfurling?: number;
  seed?: number;
}

/** Builds a trailing vine: rises, then arches over toward the light side (+x). */
export function buildVine(o: VineOptions): Pick<PlantState, 'structure'> & { ageHours: number } {
  const r = rng(o.seed ?? 42);
  const nodes: StemNode[] = [];
  let nextId = 0;
  const hoursPerNode = 16;
  const add = (parent: number | null, angle: number, length: number, born: number): StemNode => {
    const n: StemNode = {
      id: nextId++,
      parent,
      angle,
      length,
      thickness: 0.35,
      bornAtHours: born,
      leaf: null,
      flower: null,
      bud: 'dormant',
      budPressure: 0,
    };
    nodes.push(n);
    return n;
  };
  const root = add(null, 0, 0, 0);
  root.bud = 'spent';

  const grow = (from: StemNode, count: number, startAngle: number, startHour: number) => {
    let prev = from;
    const chain: StemNode[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i === 0 ? startAngle : 0.12) + r.range(-0.05, 0.05);
      const n = add(
        prev.id,
        angle,
        o.internode * r.range(0.85, 1.15),
        startHour + i * hoursPerNode,
      );
      n.thickness = Math.max(0.12, 0.35 - i * 0.01);
      n.leaf = {
        size: 1,
        side: i % 2 === 0 ? 1 : -1,
        angle: 0.9 + r.range(-0.15, 0.15),
        health: 1,
        yellowing: 0,
        scorch: 0,
      };
      chain.push(n);
      prev = n;
    }
    const unfurling = o.unfurling ?? 2;
    // slice(-0) would return the whole chain, so guard zero explicitly.
    (unfurling > 0 ? chain.slice(-unfurling) : []).forEach((n, i, arr) => {
      if (n.leaf) n.leaf.size = (i + 1) / (arr.length + 1);
    });
    if (prev !== from) prev.bud = 'tip';
    return chain;
  };

  const main = grow(root, o.mainNodes, 0.05, hoursPerNode);
  (o.branches ?? []).forEach((b, i) => {
    const at = main[b.at];
    if (at) {
      at.bud = 'spent';
      // Alternate sides so a heavily branched plant spreads both ways.
      grow(at, b.nodes, i % 2 === 0 ? -0.6 : 0.6, at.bornAtHours + 48);
    }
  });
  const ageHours = Math.max(...nodes.map((n) => n.bornAtHours)) + hoursPerNode / 2;
  return { structure: { nodes, nextNodeId: nextId, rootFullness: 0.4 }, ageHours };
}

function plant(id: string, name: string, overrides: Partial<PlantState>): PlantState {
  const vine = buildVine({ mainNodes: 20, branches: [{ at: 6, nodes: 8 }], internode: 2.6 });
  return {
    formatVersion: FORMAT_VERSION,
    id,
    name,
    speciesId: fixtureSpecies.id,
    genes: fixtureGenes,
    plantedAt: Date.UTC(2026, 11, 1),
    ageHours: vine.ageHours,
    structure: vine.structure,
    condition: healthyCondition,
    pot: { size: 2, facing: 1 },
    flowering: { progress: 0.3, bloomCount: 0 },
    growerId: 'fixturePlayer',
    growerName: 'Sam',
    generation: 0,
    lineage: [],
    ...overrides,
  };
}

/** Applies a change to every leaf of a structure copy. */
function mapLeaves(
  p: PlantState,
  f: (leaf: NonNullable<StemNode['leaf']>, n: StemNode, i: number) => void,
): PlantState {
  const copy = structuredClone(p);
  copy.structure.nodes.forEach((n, i) => n.leaf && f(n.leaf, n, i));
  return copy;
}

const seedlingVine = buildVine({ mainNodes: 4, internode: 1.6, unfurling: 2 });
export const seedling = plant('fxSeedling01', 'Sprout', {
  ageHours: seedlingVine.ageHours,
  structure: { ...seedlingVine.structure, rootFullness: 0.1 },
  pot: { size: 1, facing: 1 },
  flowering: { progress: 0, bloomCount: 0 },
});

export const healthy = plant('fxHealthy001', 'Fern Gully', {});

export const thirsty = plant('fxThirsty001', 'Parched', {
  condition: {
    ...healthyCondition,
    soilMoisture: 0.04,
    hoursUnattended: 30,
    turgor: 0.2,
    vigor: 0.4,
    stress: { ...healthyCondition.stress, drought: 0.85 },
  },
});

export const overwatered = mapLeaves(
  plant('fxSoggy00001', 'Soggy', {
    condition: {
      ...healthyCondition,
      soilMoisture: 0.97,
      turgor: 0.7,
      vigor: 0.45,
      stress: { ...healthyCondition.stress, overwater: 0.75 },
    },
  }),
  // Older (lower) leaves yellow first.
  (leaf, n) => {
    leaf.yellowing = n.bornAtHours < 150 ? 0.6 : 0.15;
  },
);

const leggyVine = buildVine({ mainNodes: 12, internode: 5.5, seed: 7 });
export const leggy = mapLeaves(
  plant('fxLeggy00001', 'Stretch', {
    ageHours: leggyVine.ageHours,
    structure: leggyVine.structure,
    condition: {
      ...healthyCondition,
      lightExposure: 0.08,
      vigor: 0.5,
      stress: { ...healthyCondition.stress, lowLight: 0.8 },
    },
  }),
  (leaf) => {
    leaf.size = Math.min(leaf.size, 0.6);
  },
);

export const scorched = mapLeaves(
  plant('fxScorched01', 'Crispy', {
    condition: {
      ...healthyCondition,
      lightExposure: 0.98,
      vigor: 0.5,
      stress: { ...healthyCondition.stress, highLight: 0.8 },
    },
  }),
  (leaf) => {
    if (leaf.side === 1) leaf.scorch = 0.6;
  },
);

export const rootBound = (() => {
  const p = plant('fxRootBound1', 'Cramped', {
    pot: { size: 1, facing: 1 },
    condition: {
      ...healthyCondition,
      vigor: 0.45,
      stress: { ...healthyCondition.stress, rootBound: 0.8 },
    },
  });
  p.structure.rootFullness = 1.3;
  return p;
})();

export const dormant = mapLeaves(
  plant('fxDormant001', 'Sleepy', {
    condition: {
      ...healthyCondition,
      soilMoisture: 0.02,
      turgor: 0.25,
      vigor: 0.15,
      stress: { ...healthyCondition.stress, drought: 0.9 },
      hoursUnattended: 60,
      dormant: true,
    },
  }),
  (leaf, _n, i) => {
    leaf.health = i % 3 === 0 ? 0.3 : 0.7;
    leaf.yellowing = i % 3 === 0 ? 0.5 : 0.1;
  },
);

export const flowering = (() => {
  const p = plant('fxFlowering1', 'Bloom', {
    flowering: { progress: 1, bloomCount: 1 },
    condition: { ...healthyCondition, vigor: 0.95 },
    genes: { ...fixtureGenes, variegation: { pattern: 'marbled', amount: 0.35 } },
    generation: 2,
    lineage: [
      { plantId: 'fxParent0001', plantName: 'Old Faithful', growerId: 'p2', growerName: 'Ana' },
      { plantId: 'fxGrandpa001', plantName: 'Matriarch', growerId: 'p3', growerName: 'Lee' },
    ],
  });
  const withLeaves = p.structure.nodes.filter((n) => n.leaf);
  [8, 13, 18].forEach((i, k) => {
    const n = withLeaves[i];
    if (n) n.flower = { openness: k === 2 ? 0.4 : 1, bornAtHours: p.ageHours - 20 };
  });
  return p;
})();

/**
 * Worst case for size and speed: exactly fixtureSpecies.growth.maxNodes nodes,
 * heavily branched, flowering, variegated, with a full lineage of long names.
 * The share codec's size budget and the renderer's frame time are tested on this.
 */
export const largest = (() => {
  const vine = buildVine({
    mainNodes: 79,
    // 8 branches × 15 nodes + 79 main + 1 root = 200 = maxNodes
    branches: [5, 12, 20, 28, 36, 44, 52, 60].map((at) => ({ at, nodes: 15 })),
    internode: 2.2,
    seed: 2026,
  });
  const p = plant('fxLargest001', 'The Enormous Heirloom Vine of the Sunny Kitchen', {
    ageHours: vine.ageHours,
    structure: { ...vine.structure, rootFullness: 0.9 },
    pot: { size: 5, facing: -1 },
    flowering: { progress: 1, bloomCount: 3 },
    condition: { ...healthyCondition, vigor: 0.95 },
    genes: {
      ...fixtureGenes,
      variegation: { pattern: 'speckled', amount: 0.55 },
      mutations: ['variegated-sport', 'giant-leaf'],
    },
    generation: 12,
    // Distinct names and random-looking ids, so text doesn't compress away.
    lineage: [
      ['Wx7Kq2Lp9Zr4', 'Marigold Over The Radiator', 'b3Ty8Nf1Hs6V', 'Priyanka Ramaswamy'],
      ['Jd5Qm0Xc8Ae2', 'Grandmother Okonkwo Original', 'Ug4Rk9Wz2Pl7', 'Chidinma Okonkwo-Bell'],
      ['Fs1Vb6Ny3Gt0', 'Bathroom Shelf Survivor', 'Ze8Mh5Qj0Cx3', 'Mateusz Wiśniewski'],
      ['Oc9Lw4Ei7Rk1', 'The Office Monstrosity', 'Ka2Dn6Yv1Sb8', 'Ingrid Halvorsen'],
      ['Py3Hg8Tm5Uz6', 'Cutting From The Café', 'Rl0Xs7Fe4Wq9', 'Tomás Echeverría'],
      ['Ib6Zc1Ko9Ad4', 'Wedding Centrepiece 2019', 'Vn5Gp3Lu8Hm2', 'Aaliyah Washington'],
      ['Ml2Ej7Wr0Bs5', 'Dorm Room Legend', 'Hq9Ct4Zx6Nk1', 'Kenji Yamamoto'],
      ['Sx8Fa3Yi1Ov7', 'Very First Pothos', 'Gd1Uw0Pr5Jl4', 'Siobhán Ní Bhriain'],
    ]
      .slice(0, MAX_LINEAGE)
      .map(([plantId, plantName, growerId, growerName]) => ({
        plantId: plantId as string,
        plantName: plantName as string,
        growerId: growerId as string,
        growerName: growerName as string,
      })),
  });
  // Mixed leaf condition and sizes, the way a real mature plant looks.
  const r = rng(77);
  for (const n of p.structure.nodes) {
    n.budPressure = n.bud === 'dormant' ? r.range(0, 3) : 0;
    if (!n.leaf) continue;
    n.leaf.size = Math.min(n.leaf.size, r.range(0.55, 1));
    n.leaf.health = r.range(0.4, 1);
    n.leaf.yellowing = r.chance(0.35) ? r.range(0, 0.7) : 0;
    n.leaf.scorch = r.chance(0.25) ? r.range(0, 0.6) : 0;
  }
  p.structure.nodes
    .filter((n) => n.leaf)
    .forEach((n, i) => {
      if (i % 10 === 0) n.flower = { openness: (i % 3) / 2, bornAtHours: p.ageHours - 24 };
    });
  return p;
})();

/** Every fixture, by name. Handy for dev pages and table-driven tests. */
export const allFixtures = {
  seedling,
  healthy,
  thirsty,
  overwatered,
  leggy,
  scorched,
  rootBound,
  dormant,
  flowering,
  largest,
} satisfies Record<string, PlantState>;
