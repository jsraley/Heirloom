/**
 * Balance constants that are the same for every species (species-specific
 * numbers live in SpeciesDef). Task 3A tunes these.
 */

/**
 * The sim advances only in whole steps, aligned to multiples of this many hours
 * of plant age, so results do not depend on how time is split into ticks.
 */
export const STEP_HOURS = 0.25;

export const WATER = {
  /** Soil moisture added by one watering. */
  amount: 0.3,
  /**
   * One watering always fills at least to this far below the top of the ideal
   * band, so a parched plant gets a real drink and not a sip.
   */
  fillBelowMax: 0.05,
  /** Larger pots dry slower, by this much per extra size. */
  potSlowdown: 0.15,
  /** Soil this far above the ideal band does no harm, so one extra drink is fine. */
  grace: 0.1,
  /** How far beyond that counts as full overwatering stress. */
  span: 0.15,
};

export const LIGHT = {
  /** Time constant of the rolling light average, hours. */
  averageHours: 12,
  /** How far below or above the ideal band counts as full stress. */
  lowSpan: 0.25,
  highSpan: 0.2,
  /** Absolute direction, radians from up, that stems bend toward. */
  windowAngle: 1.2,
};

/** Hours for a condition value to travel the whole 0..1 range. */
export const HOURS = {
  droughtRise: 20,
  droughtRecovery: 12,
  overwaterRise: 24,
  overwaterFall: 24,
  lightStress: 36,
  rootStress: 12,
  turgor: 8,
  vigor: 18,
};

export const ROOTS = {
  /** Root fullness at which the root-bound stress starts, and its span to 1. */
  stressFrom: 0.9,
  stressSpan: 0.5,
  max: 1.5,
};

export const LEAF = {
  /** Size of a leaf that has just emerged. */
  startSize: 0.15,
  /** Share of mature size lost by leaves unfurling in very low light. */
  lowLightShrink: 0.4,
  /** How much longer internodes grow in very low light. */
  legginess: 1.8,
  yellowingHours: 60,
  yellowingFadeHours: 96,
  scorchHours: 60,
  scorchFadeHours: 240,
  droughtDamageHours: 18,
  /** Drought stress below this does no lasting damage. */
  droughtDamageFrom: 0.4,
  burnDamageHours: 96,
  healHours: 72,
  /** Leaves this unhealthy fall off. */
  dropHealth: 0.2,
  /** A plant never drops below this many leaves. */
  minLeaves: 3,
  /** Leaves older than this suffer first. */
  oldAfterHours: 96,
};

export const STEM = {
  startThickness: 0.14,
  thickenPerNode: 0.006,
  maxThickness: 0.6,
  /** Random wobble of each new segment, radians either way. */
  jitter: 0.08,
  /** Bend from species.growth.sag per new segment, radians. */
  sagPerNode: 0.12,
  /** Stems never point further from straight up than this. */
  maxDirection: 2.8,
};

export const BRANCH = {
  /** Time constant for a dormant bud's pressure to build, hours at full vigour. */
  buildHours: 48,
  minAngle: 0.6,
  maxAngle: 1.0,
  /** Pressure added to the 2nd and 3rd dormant buds below a cut. */
  wakeBoosts: [0.7, 0.35],
};

export const FLOWER = {
  openHours: 12,
  lifeHours: 72,
  perBloom: 3,
};

/** When care counts as helping (see helps in index.ts). */
export const CARE = {
  /** Below this, no stress is notable and any care wakes a dormant plant. */
  notableStress: 0.25,
};

export const POT_MAX_SIZE = 5;
/** Share of the roots kept when a plant already in the largest pot is repotted. */
export const ROOT_TRIM = 0.6;

/** Tags for randomFor, so each decision about a node gets its own value. */
export const DECISION = {
  tip: 1,
  branch: 2,
  shape: 3,
  side: 4,
  frailty: 5,
  bloom: 6,
};
