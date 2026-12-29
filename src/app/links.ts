/** Building share links and reading them back. Pure. */
import {
  FORMAT_VERSION,
  type CuttingPayload,
  type DecodeError,
  type DecodeResult,
  type Player,
  type PlantState,
  type Rng,
  type ShowcasePayload,
} from '../core';
import { buildShareUrl, parseShareHash } from '../share';
import { getSpecies, takeCutting } from '../species';
import { cleanLineage, cleanName, cleanPlantName, MAX_PLAYER_NAME_LENGTH, nameFor } from './names';

/** A new cutting of a plant, or null if its species is unknown. The plant is not changed. */
export function cuttingOf(plant: PlantState, random: Rng): CuttingPayload | null {
  const species = getSpecies(plant.speciesId);
  return species ? takeCutting(plant, species, random) : null;
}

/** The link to a cutting of the player's plant, or null if its species is unknown. */
export function cuttingUrl(
  base: string,
  plant: PlantState,
  player: Player,
  random: Rng,
): string | null {
  const cutting = cuttingOf(plant, random);
  if (!cutting) return null;
  const lineage = cutting.lineage.map((entry) => ({
    ...entry,
    growerName: nameFor(player, entry.growerId, entry.growerName),
  }));
  return buildShareUrl(base, { kind: 'cutting', payload: { ...cutting, lineage } });
}

/** The link that shows the player's plant as it is now. */
export function showcaseUrl(base: string, plant: PlantState, player: Player): string {
  const shown: PlantState = {
    ...plant,
    growerName: nameFor(player, plant.growerId, plant.growerName),
    lineage: plant.lineage.map((entry) => ({
      ...entry,
      growerName: nameFor(player, entry.growerId, entry.growerName),
    })),
  };
  return buildShareUrl(base, {
    kind: 'showcase',
    payload: { formatVersion: FORMAT_VERSION, plant: shown },
  });
}

export type OpenedLink =
  | { kind: 'cutting'; cutting: CuttingPayload }
  | { kind: 'showcase'; plant: PlantState }
  | { kind: 'error'; message: string };

const MESSAGES: Record<DecodeError, string> = {
  malformed: 'That link is broken. Ask your friend to send it again.',
  corrupt: 'That link is damaged. Ask your friend to send it again.',
  'unsupported-version':
    'That link is from a newer Heirloom. Reload to update, then open it again.',
  'unknown-species': 'That link holds a kind of plant this Heirloom doesn’t know yet.',
};

const failed = (error: DecodeError): OpenedLink => ({ kind: 'error', message: MESSAGES[error] });

/** What a URL fragment holds, with its names cleaned. null if it isn't a share link. */
export function openedLink(hash: string): OpenedLink | null {
  const link = parseShareHash(hash);
  if (!link) return null;
  return link.kind === 'cutting' ? openedCutting(link.result) : openedShowcase(link.result);
}

function openedCutting(result: DecodeResult<CuttingPayload>): OpenedLink {
  if (!result.ok) return failed(result.error);
  const cutting = result.value;
  if (!getSpecies(cutting.speciesId)) return failed('unknown-species');
  return { kind: 'cutting', cutting: { ...cutting, lineage: cleanLineage(cutting.lineage) } };
}

function openedShowcase(result: DecodeResult<ShowcasePayload>): OpenedLink {
  if (!result.ok) return failed(result.error);
  const { plant } = result.value;
  if (!getSpecies(plant.speciesId)) return failed('unknown-species');
  return {
    kind: 'showcase',
    plant: {
      ...plant,
      name: cleanPlantName(plant.name),
      growerName: cleanName(plant.growerName, MAX_PLAYER_NAME_LENGTH),
      lineage: cleanLineage(plant.lineage),
    },
  };
}
