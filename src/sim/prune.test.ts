import { describe, expect, it } from 'vitest';
import { type NodeId, type PlantState } from '../core';
import { allFixtures } from '../core/fixtures';
import { applyAction } from './index';
import { good, species, tend, valid, water } from './testing';

const prune = (p: PlantState, nodeId: NodeId) =>
  valid(applyAction(p, { type: 'prune', nodeId }, species));
const node = (p: PlantState, id: NodeId) => p.structure.nodes.find((n) => n.id === id);
const childrenOf = (p: PlantState, id: NodeId) => p.structure.nodes.filter((n) => n.parent === id);

// Main stem is ids 1..20; a side branch (21..28) leaves node 7.
const plant = water(allFixtures.healthy);

describe('prune', () => {
  it('removes the whole subtree and nothing else', () => {
    const p = prune(plant, 10);
    const gone = Array.from({ length: 11 }, (_, i) => 10 + i);
    expect(p.structure.nodes.map((n) => n.id)).toEqual(
      plant.structure.nodes.map((n) => n.id).filter((id) => !gone.includes(id)),
    );
    expect(p.structure.nextNodeId).toBe(plant.structure.nextNodeId);
    expect(node(plant, 10)).toBeDefined();
  });

  it('turns the end of a cut stem into a growing tip that regrows with new ids', () => {
    const p = prune(plant, 10);
    expect(node(p, 9)?.bud).toBe('tip');
    const later = tend(p, good, 48);
    const regrown = childrenOf(later, 9);
    expect(regrown.length).toBeGreaterThan(0);
    expect(regrown.every((n) => n.id >= plant.structure.nextNodeId)).toBe(true);
  });

  it('wakes the bud where a side branch was removed', () => {
    const p = prune(plant, 21);
    expect(node(p, 7)?.bud).toBe('dormant');
    const later = tend(p, good, 1);
    expect(childrenOf(later, 7)).toHaveLength(2);
    expect(node(later, 7)?.bud).toBe('spent');
  });

  it('nudges buds further below the cut', () => {
    const p = prune(plant, 10);
    expect(node(p, 8)?.budPressure).toBeGreaterThan(0);
    expect(node(p, 6)?.budPressure).toBeGreaterThan(0);
    expect(node(p, 3)?.budPressure).toBe(0);
  });

  it('can cut back to the soil and still regrow', () => {
    const p = prune(plant, 1);
    expect(p.structure.nodes).toHaveLength(1);
    expect(p.structure.nodes[0]?.bud).toBe('tip');
    expect(tend(p, good, 48).structure.nodes.length).toBeGreaterThan(1);
  });

  it.each([0, 9999])('ignores node %s', (id) => {
    expect(prune(plant, id).structure).toEqual(plant.structure);
  });
});
