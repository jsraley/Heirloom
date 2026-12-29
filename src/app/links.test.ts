import { describe, expect, it } from 'vitest';
import { rng } from '../core';
import { allFixtures } from '../core/fixtures';
import { PLAYABLE_SPECIES_IDS } from '../species';
import { cuttingUrl, openedLink, showcaseUrl } from './links';

const plant = { ...allFixtures.healthy, speciesId: PLAYABLE_SPECIES_IDS[0]! };
const player = { id: plant.growerId, displayName: 'Robin' };
const base = 'https://example.test/Heirloom/';
const hashOf = (url: string) => url.slice(url.indexOf('#'));

describe('links', () => {
  it('round-trips a cutting under the current name', () => {
    const url = cuttingUrl(base, plant, player, rng(1))!;
    expect(url.startsWith(`${base}#c=`)).toBe(true);
    const opened = openedLink(hashOf(url));
    if (opened?.kind !== 'cutting') throw new Error('not a cutting');
    expect(opened.cutting.lineage[0]).toMatchObject({ plantId: plant.id, growerName: 'Robin' });
  });

  it('round-trips a view', () => {
    const url = showcaseUrl(base, plant, player);
    const opened = openedLink(hashOf(url));
    if (opened?.kind !== 'showcase') throw new Error('not a view');
    expect(opened.plant).toMatchObject({ id: plant.id, growerName: 'Robin' });
  });

  it('gives no link for an unknown species', () => {
    expect(cuttingUrl(base, { ...plant, speciesId: 'triffid' }, player, rng(1))).toBeNull();
  });

  it('ignores a fragment that is not a share link', () => {
    expect(openedLink('')).toBeNull();
    expect(openedLink('#about')).toBeNull();
  });

  it('explains a damaged link', () => {
    const hash = hashOf(cuttingUrl(base, plant, player, rng(1))!);
    expect(openedLink(hash.slice(0, -6))).toMatchObject({ kind: 'error' });
  });
});
