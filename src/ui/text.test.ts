import { describe, expect, it } from 'vitest';
import { allFixtures } from '../core/fixtures';
import type { LineageEntry } from '../core';
import { cuttingQuestion, describeAncestry, describeLook, lightWord, slotLabel } from './text';

const entry = (growerName: string, plantName: string, growerId = 'other'): LineageEntry => ({
  plantId: `${plantName}-id`,
  plantName,
  growerId,
  growerName,
});

const family = (depth: number) =>
  Array.from({ length: depth }, (_, i) =>
    i === depth - 1 ? entry('Sam', 'Pothos') : entry('Ana', `Vine ${i}`),
  );

describe('describeAncestry', () => {
  it('calls a starter plant an original', () => {
    const a = describeAncestry({ lineage: [], generation: 0 });
    expect(a.headline).toBe('An original: the first of its line.');
    expect(a.ancestors).toEqual([]);
  });

  it.each([
    [1, "Child of Sam's Pothos"],
    [2, "Grandchild of Sam's Pothos"],
    [3, "Great-grandchild of Sam's Pothos"],
    [4, "Great-great-grandchild of Sam's Pothos"],
    [6, "Descendant, 6 generations down, of Sam's Pothos"],
  ])('words a family %i deep', (depth, headline) => {
    const a = describeAncestry({ lineage: family(depth), generation: depth });
    expect(a.headline).toBe(headline);
    expect(a.ancestors).toHaveLength(depth);
    expect(a.note).toBeNull();
  });

  it('lists ancestors nearest first with their relation', () => {
    const a = describeAncestry({ lineage: family(3), generation: 3 });
    expect(a.ancestors.map((x) => x.relation)).toEqual([
      'Parent',
      'Grandparent',
      'Great-grandparent',
    ]);
  });

  it('notes when older generations were dropped', () => {
    expect(describeAncestry({ lineage: family(8), generation: 12 }).note).toContain('further');
  });

  it('says "your" for the player’s own plants and copes with a missing name', () => {
    const own = describeAncestry({ lineage: [entry('Sam', 'Pothos', 'me')], generation: 1 }, 'me');
    expect(own.headline).toBe('Child of your Pothos');
    const anon = describeAncestry({ lineage: [entry('  ', 'Pothos')], generation: 1 });
    expect(anon.headline).toBe("Child of a friend's Pothos");
  });

  it('copes with a cutting that has no recorded lineage', () => {
    expect(describeAncestry({ lineage: [], generation: 2 }).headline).toContain('lost');
  });
});

describe('other wording', () => {
  it('asks about a cutting by its parent', () => {
    expect(cuttingQuestion({ lineage: [entry('Sam', 'Pothos')] })).toBe(
      "Plant this cutting from Sam's Pothos?",
    );
    expect(cuttingQuestion({ lineage: [] })).toBe('Plant this cutting?');
  });

  it('labels slots in words, without light numbers', () => {
    expect(slotLabel(0, 'plant', 0.9, 'Fern')).toBe('Fern, spot 1, bright');
    expect(slotLabel(1, 'empty', 0.5)).toBe('Spot 2, empty, soft light');
    expect(slotLabel(4, 'locked', 0.1)).toBe('Spot 5, locked');
    expect(lightWord(0.2)).toBe('shady');
  });

  it('describes what a plant looks like', () => {
    expect(describeLook(allFixtures.healthy)).toBe('Fern Gully: looking well.');
    expect(describeLook(allFixtures.thirsty)).toContain('drooping');
    expect(describeLook(allFixtures.overwatered)).toContain('yellow');
    expect(describeLook(allFixtures.scorched)).toContain('brown');
    expect(describeLook(allFixtures.leggy)).toContain('long and pale');
    expect(describeLook(allFixtures.rootBound)).toContain('roots');
    expect(describeLook(allFixtures.flowering)).toContain('flower');
    expect(describeLook(allFixtures.dormant)).toContain('resting');
  });

  it('never puts a number in a description', () => {
    for (const plant of Object.values(allFixtures)) {
      expect(describeLook({ ...plant, name: 'Plant' })).not.toMatch(/\d/);
    }
  });
});
