/**
 * Every phrase the UI builds from game data. Pure functions.
 * Needs are never shown as numbers: light becomes a word, condition becomes a look.
 */
import type { CuttingPayload, LineageEntry, PlantState, PlayerId } from '../core';

/** "Sam's Pothos", or "your Pothos" when the player grew it themselves. */
export function ownedName(entry: LineageEntry, selfId?: PlayerId): string {
  if (selfId !== undefined && entry.growerId === selfId) return `your ${entry.plantName}`;
  const grower = entry.growerName.trim();
  return grower ? `${grower}'s ${entry.plantName}` : `a friend's ${entry.plantName}`;
}

/** What you are to an ancestor `stepsBack` generations above you (1 = parent). */
export function descendantWord(stepsBack: number): string {
  if (stepsBack <= 1) return 'child';
  if (stepsBack <= 4) return `${'great-'.repeat(stepsBack - 2)}grandchild`;
  return `descendant, ${stepsBack} generations down,`;
}

/** What an ancestor `stepsBack` generations up is to you (1 = parent). */
export function ancestorWord(stepsBack: number): string {
  if (stepsBack <= 1) return 'Parent';
  if (stepsBack <= 4) return capitalise(`${'great-'.repeat(stepsBack - 2)}grandparent`);
  return `${stepsBack} generations back`;
}

const capitalise = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export interface Ancestry {
  headline: string;
  /** Nearest first. */
  ancestors: { relation: string; name: string }[];
  /** Set when the family goes back further than the plant remembers. */
  note: string | null;
}

/** Wording for the ancestry panel, told from the oldest ancestor still remembered. */
export function describeAncestry(
  plant: Pick<PlantState, 'lineage' | 'generation'>,
  selfId?: PlayerId,
): Ancestry {
  const { lineage, generation } = plant;
  const oldest = lineage[lineage.length - 1];
  const ancestors = lineage.map((entry, i) => ({
    relation: ancestorWord(i + 1),
    name: ownedName(entry, selfId),
  }));
  if (!oldest) {
    return {
      headline:
        generation === 0
          ? 'An original: the first of its line.'
          : 'A cutting whose family story has been lost.',
      ancestors,
      note: null,
    };
  }
  const word = descendantWord(lineage.length);
  return {
    headline: `${capitalise(word)} of ${ownedName(oldest, selfId)}`,
    ancestors,
    note:
      generation > lineage.length ? 'The family goes back further than anyone remembers.' : null,
  };
}

export function cuttingQuestion(cutting: Pick<CuttingPayload, 'lineage'>): string {
  const parent = cutting.lineage[0];
  return parent ? `Plant this cutting from ${ownedName(parent)}?` : 'Plant this cutting?';
}

export function lightWord(light: number): 'bright' | 'soft light' | 'shady' {
  if (light >= 0.7) return 'bright';
  return light >= 0.45 ? 'soft light' : 'shady';
}

export type SlotKind = 'locked' | 'empty' | 'plant';

/** Accessible name of a sill position. `index` is 0-based. */
export function slotLabel(index: number, kind: SlotKind, light: number, plantName = ''): string {
  const spot = `spot ${index + 1}`;
  if (kind === 'locked') return `Spot ${index + 1}, locked`;
  if (kind === 'empty') return `Spot ${index + 1}, empty, ${lightWord(light)}`;
  return `${plantName}, ${spot}, ${lightWord(light)}`;
}

/**
 * The plant's appearance in words, for people who can't see the canvas.
 * It says what an eye would see, never causes or levels.
 */
export function describeLook(plant: PlantState): string {
  const leaves = plant.structure.nodes.flatMap((n) => (n.leaf ? [n.leaf] : []));
  const some = (test: (leaf: (typeof leaves)[number]) => boolean) =>
    leaves.filter(test).length > leaves.length * 0.1;
  const looks: string[] = [];
  if (plant.condition.turgor < 0.6) looks.push('leaves drooping');
  if (some((l) => l.yellowing > 0.3)) looks.push('some leaves yellow');
  if (some((l) => l.scorch > 0.3)) looks.push('some leaf edges brown and crisp');
  if (plant.condition.stress.lowLight > 0.5) looks.push('stems long and pale');
  if (plant.structure.rootFullness >= 1) looks.push('roots showing');
  if (plant.structure.nodes.some((n) => n.flower)) looks.push('in flower');
  if (plant.condition.dormant) looks.push('resting');
  return `${plant.name}: ${looks.length ? looks.join(', ') : 'looking well'}.`;
}
