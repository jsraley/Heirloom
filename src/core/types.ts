/**
 * Heirloom shared contracts.
 *
 * Every module talks to every other module only through the types in this
 * file and the signatures in each module's index.ts. Changing anything here
 * is a contract change: open a separate small PR for it (see CONTRIBUTING.md).
 *
 * ── Conventions ────────────────────────────────────────────────────────────
 * - The game is a 2D side view of the windowsill.
 * - Lengths are centimetres. The plant's origin (0, 0) is where the main stem
 *   meets the soil surface; +x is the viewer's right, +y is UP (renderers flip).
 * - Angles are radians. A direction of 0 points straight up; positive angles
 *   turn toward +x (clockwise on screen).
 * - Time is in hours of game time for simulation (`dtHours`, `ageHours`) and
 *   epoch milliseconds for wall-clock timestamps (`...At` fields).
 * - Values documented as `0..1` are normalised; anything outside is a bug
 *   (see validatePlant in ./validate.ts).
 * - Genes are normalised 0..1 and are interpreted through the species'
 *   ranges, so the share codec can quantise them to bytes and a species can
 *   be rebalanced without breaking old links.
 */

/** Bumped whenever a persisted or shared shape changes incompatibly. */
export const FORMAT_VERSION = 1;

// ── Identifiers ──────────────────────────────────────────────────────────────

/** Random, URL-safe, globally unique enough (e.g. 12 base64url chars). */
export type PlantId = string;
/**
 * Random id created on first launch; becomes the account id once there is a server.
 * PUBLIC: it travels in every shared cutting and view link. Never use it as a
 * password, token or proof of identity; the server must authenticate separately.
 */
export type PlayerId = string;
/** Stable species key, e.g. "trailing-vine". Never reused for a different species. */
export type SpeciesId = string;
/** Unique within one plant. Never reused after pruning, so links stay unambiguous. */
export type NodeId = number;

// ── Leaf shapes ──────────────────────────────────────────────────────────────

/**
 * Every leaf shape the renderer can draw. Species may only use these.
 * Adding a shape: add it here (contract PR), then teach the renderer.
 * Never remove or rename one: old plants and links refer to them.
 */
export const LEAF_SHAPES = ['heart', 'oval', 'lance', 'round', 'lobed'] as const;
export type LeafShapeId = (typeof LEAF_SHAPES)[number];

export const isLeafShape = (value: string): value is LeafShapeId =>
  (LEAF_SHAPES as readonly string[]).includes(value);

/** A number expected to lie in 0..1. Documentation only; not enforced by the compiler. */
export type Unit = number;

// ── Genes ────────────────────────────────────────────────────────────────────

export type VariegationPattern = 'none' | 'speckled' | 'marbled' | 'edged' | 'sectoral';

/** Heritable traits. Every numeric gene is 0..1 and mapped through SpeciesDef.genes. */
export interface Genes {
  /** Seeds this plant's own randomness (leaf jitter, branch choices). uint32. */
  seed: number;
  /** Position along the species' list of leaf shapes; renderers blend neighbours. */
  leafShape: Unit;
  leafSize: Unit;
  leafHue: Unit;
  leafSaturation: Unit;
  leafLightness: Unit;
  variegation: {
    pattern: VariegationPattern;
    /** How much of the leaf is variegated. 0 when pattern is 'none'. */
    amount: Unit;
  };
  /** Higher = shorter internodes and more leaves per length (compact, bushy). */
  bushiness: Unit;
  /** Chance that a node's bud breaks into a side branch. */
  branching: Unit;
  /** How strongly growth bends toward light. */
  phototropism: Unit;
  /** Rare mutation tags, for display ("variegated sport"). Looks come from the genes above. */
  mutations: string[];
}

// ── Structure ────────────────────────────────────────────────────────────────

export interface Leaf {
  /** 0 = just emerging, 1 = fully unfurled at this plant's mature leaf size. */
  size: Unit;
  /** Which side of the stem it grows on. */
  side: -1 | 1;
  /** Angle of the leaf relative to its stem direction, radians. */
  angle: number;
  /** 1 = healthy; lower = damaged, eventually dropped by the sim. */
  health: Unit;
  /** 0..1 yellowing (overwatering, age). */
  yellowing: Unit;
  /** 0..1 brown crispy damage (too much light). */
  scorch: Unit;
}

export interface Flower {
  /** 0 = bud, 1 = fully open. */
  openness: Unit;
  bornAtHours: number;
}

/**
 * One node on a stem, plus the stem segment that leads to it from its parent.
 * The plant is a tree of nodes stored flat (see PlantStructure.nodes).
 */
export interface StemNode {
  id: NodeId;
  /** null only for the root node, which sits at the origin. */
  parent: NodeId | null;
  /** Segment direction relative to the parent segment's direction, radians. */
  angle: number;
  /** Segment length from parent to this node, cm. 0 for the root node. */
  length: number;
  /** Segment thickness, cm. */
  thickness: number;
  /** Plant age (hours) when this node formed. */
  bornAtHours: number;
  leaf: Leaf | null;
  flower: Flower | null;
  /**
   * Growth state of this node's bud:
   * - 'tip'     the growing end of a stem
   * - 'dormant' an axillary bud that may break later (e.g. after pruning)
   * - 'spent'   has already branched, or will never grow
   */
  bud: 'tip' | 'dormant' | 'spent';
  /**
   * Accumulated pressure for this bud to break (≥ 0). The sim adds
   * rate × dtHours each tick, and the bud breaks once budPressure passes
   * a fixed per-node threshold from randomFor. Accumulating makes the outcome
   * the same however time is split (see randomFor in ./rng.ts).
   */
  budPressure: number;
}

export interface PlantStructure {
  /** Always contains the root node (parent === null). Order is not meaningful. */
  nodes: StemNode[];
  /** Next id to hand out; ids are never reused. */
  nextNodeId: NodeId;
  /** How much of the pot the roots fill. ≥ 1 means root-bound (roots visible). */
  rootFullness: number;
}

// ── Condition ────────────────────────────────────────────────────────────────

/** Short-term state the player reads from the plant's appearance. */
export interface PlantCondition {
  /** 0..1 soil moisture. */
  soilMoisture: Unit;
  /** Rolling average of light received, 0..1. */
  lightExposure: Unit;
  /** 1 = upright and crisp, 0 = fully drooping. */
  turgor: Unit;
  /** Overall growth vigour; drives growth speed and flowering. */
  vigor: Unit;
  /** Each 0..1. Renderers turn these into visual signals; nothing shows raw numbers. */
  stress: {
    drought: Unit;
    overwater: Unit;
    lowLight: Unit;
    highLight: Unit;
    rootBound: Unit;
  };
  /**
   * Game hours since the plant last got care that helped it.
   * The sim adds dtHours in tick. applyAction resets it to 0 only for care that
   * addresses the plant's biggest current stress (water for drought, a move for
   * light stress, a repot when root-bound, ...); with no notable stress, any
   * care resets it. Poking a struggling plant with unrelated actions does not.
   * Accumulating keeps it independent of how catch-up splits time into chunks.
   */
  hoursUnattended: number;
  /**
   * Set once hoursUnattended passes species.needs.dormancyAfterHours: the plant
   * stops getting worse. It wakes (dormant = false) exactly when hoursUnattended
   * is reset, so a dormant plant always has hoursUnattended above that threshold.
   */
  dormant: boolean;
}

// ── Lineage ──────────────────────────────────────────────────────────────────

export interface LineageEntry {
  plantId: PlantId;
  plantName: string;
  growerId: PlayerId;
  growerName: string;
}

/** Maximum ancestors carried by a plant (nearest first); keeps share links short. */
export const MAX_LINEAGE = 8;

// ── Plant ────────────────────────────────────────────────────────────────────

export interface Pot {
  /** 1 = smallest. Repotting moves up one size. */
  size: number;
  /**
   * Which way the plant faces. Rotating the pot flips this. Light comes from
   * the window on one side, so facing decides which side of the plant is lit.
   */
  facing: -1 | 1;
}

export interface PlantState {
  formatVersion: number;
  id: PlantId;
  name: string;
  speciesId: SpeciesId;
  genes: Genes;
  /** Wall-clock time the plant (or cutting) was planted. */
  plantedAt: number;
  /** Simulated age in game hours. */
  ageHours: number;
  structure: PlantStructure;
  condition: PlantCondition;
  pot: Pot;
  flowering: {
    /** 0..1 progress toward blooming while conditions stay good. */
    progress: Unit;
    /** Number of times this plant has bloomed. */
    bloomCount: number;
  };
  growerId: PlayerId;
  growerName: string;
  /** 0 for a starter plant; parent's generation + 1 for a cutting. */
  generation: number;
  /** Ancestors, nearest first, at most MAX_LINEAGE. */
  lineage: LineageEntry[];
}

// ── Species ──────────────────────────────────────────────────────────────────

export interface Range {
  min: number;
  max: number;
}

export type GrowthHabit = 'trailing' | 'upright' | 'rosette';

/**
 * A species is data. Adding a species means adding a SpeciesDef, not code.
 * Normalised genes are mapped onto these ranges with lerp(min, max, gene).
 */
export interface SpeciesDef {
  id: SpeciesId;
  formatVersion: number;
  name: string;
  habit: GrowthHabit;
  genes: {
    /** Mature leaf length, cm. */
    leafSize: Range;
    /** Leaf shapes from one extreme to the other; genes.leafShape blends along this list. */
    leafShapes: LeafShapeId[];
    /** Hue in degrees, saturation and lightness 0..1. */
    leafHue: Range;
    leafSaturation: Range;
    leafLightness: Range;
    /** Internode length, cm, at bushiness 0 (max) and 1 (min). */
    internodeLength: Range;
    /** Branch probability per node at branching gene 0 and 1. */
    branchChance: Range;
    /** Max bend toward light per segment, radians, at phototropism gene 0 and 1. */
    lightBend: Range;
  };
  growth: {
    /** New nodes per day per growing tip under ideal conditions. */
    nodesPerDay: number;
    /** Hours for a new leaf to fully unfurl. */
    leafUnfurlHours: number;
    /** Node count at which the plant counts as mature. */
    matureNodes: number;
    /** Hard cap on nodes, for performance. */
    maxNodes: number;
    /** How much stems arch downward under their own weight (trailing habits). */
    sag: number;
  };
  needs: {
    water: {
      /** Ideal soil moisture band. */
      ideal: Range;
      /** Moisture lost per day at average light. */
      dryPerDay: number;
    };
    light: {
      /** Ideal light exposure band. */
      ideal: Range;
    };
    roots: {
      /** Root fullness gained per day while growing, in pot size 1. Larger pots divide this. */
      growthPerDay: number;
    };
    /** Hours away after which the plant goes dormant instead of getting worse. */
    dormancyAfterHours: number;
  };
  flowering: {
    /** Minimum age in hours before flowering is possible. */
    minAgeHours: number;
    /** Minimum vigour that must be sustained. */
    minVigor: Unit;
    /** Hours of sustained good conditions to go from progress 0 to 1. */
    sustainHours: number;
  };
  mutation: {
    /** Max change to each numeric gene per cutting (normal drift). */
    drift: number;
    /** Chance per cutting of a rare, bigger mutation. */
    rareChance: Unit;
    /** Rare mutation tags this species can roll. */
    rare: string[];
  };
}

// ── Windowsill and environment ───────────────────────────────────────────────

export interface Slot {
  /** Light level at this position on the sill, 0..1. */
  light: Unit;
  /** Which side the window light comes from at this slot. */
  lightSide: -1 | 1;
  unlocked: boolean;
  plantId: PlantId | null;
}

export interface Windowsill {
  slots: Slot[];
}

/** What the sim needs to know about where a plant is. Derived from its Slot and Pot. */
export interface Environment {
  /** Light level reaching the plant, 0..1. */
  light: Unit;
  /** Side the light comes from in the plant's own frame (slot side × pot facing). */
  lightSide: -1 | 1;
}

// ── Actions ──────────────────────────────────────────────────────────────────

/** Actions on one plant. Handled by sim.applyAction. */
export type PlantAction =
  | { type: 'water' }
  | { type: 'rotate' }
  | { type: 'prune'; nodeId: NodeId }
  | { type: 'repot' }
  /**
   * Not a button: src/app sends this after handling a WindowsillAction move,
   * so moving a pot counts as care (it addresses light stress). Changes nothing
   * else about the plant; the new light arrives through the next Environment.
   */
  | { type: 'moved' };

/** Actions on the windowsill. Handled by src/app. */
export type WindowsillAction = { type: 'move'; plantId: PlantId; toSlot: number };

// ── Player and save ──────────────────────────────────────────────────────────

export interface Player {
  id: PlayerId;
  displayName: string;
}

export interface SaveFile {
  formatVersion: number;
  player: Player;
  windowsill: Windowsill;
  plants: PlantState[];
  /** Wall-clock time the game last simulated up to. */
  lastSimulatedAt: number;
  createdAt: number;
}

// ── Share payloads ───────────────────────────────────────────────────────────

/**
 * A cutting carries genes and ancestry, not growth. The receiver plants it
 * as a new seedling (sim.createSeedling) that their own care then shapes.
 */
export interface CuttingPayload {
  formatVersion: number;
  speciesId: SpeciesId;
  genes: Genes;
  /** The parent plant comes first. */
  lineage: LineageEntry[];
  generation: number;
}

/** A view-only snapshot of a grown plant, for live show-off links. */
export interface ShowcasePayload {
  formatVersion: number;
  plant: PlantState;
}

export type DecodeError = 'malformed' | 'corrupt' | 'unsupported-version' | 'unknown-species';

export type DecodeResult<T> = { ok: true; value: T } | { ok: false; error: DecodeError };

/** What a URL fragment contained. */
export type ShareLink =
  | { kind: 'cutting'; result: DecodeResult<CuttingPayload> }
  | { kind: 'showcase'; result: DecodeResult<ShowcasePayload> };

// ── Rendering ────────────────────────────────────────────────────────────────

export interface RenderOptions {
  /** Canvas pixels per centimetre. */
  scale: number;
  /** Canvas pixel position of the plant's origin (soil surface, main stem). */
  originX: number;
  originY: number;
  /** Seconds, for idle sway. Pass 0 for a still image. */
  time: number;
  /** Draw the pot and soil. */
  drawPot: boolean;
}

// ── Storage ──────────────────────────────────────────────────────────────────

/** The subset of the Web Storage API that save/load uses, so tests can fake it. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
