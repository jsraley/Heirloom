import type { NodeId, PlantState, StemNode } from '../core';
import { branchThreshold } from './growth';
import { BRANCH } from './tuning';

/**
 * Remove a node and everything growing from it, then wake buds below the cut.
 * The root and unknown ids are ignored. Mutates `plant`, which must be a private
 * copy. Woken buds break on the next simulation step.
 */
export function prune(plant: PlantState, nodeId: NodeId): void {
  const { nodes } = plant.structure;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const cut = byId.get(nodeId);
  if (!cut || cut.parent === null) return;

  const children = new Map<NodeId, NodeId[]>();
  for (const n of nodes) {
    if (n.parent === null) continue;
    const list = children.get(n.parent);
    if (list) list.push(n.id);
    else children.set(n.parent, [n.id]);
  }
  const removed = new Set<NodeId>();
  const stack = [cut.id];
  while (stack.length > 0) {
    const id = stack.pop() as NodeId;
    removed.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  plant.structure.nodes = nodes.filter((n) => !removed.has(n.id));

  const parent = byId.get(cut.parent) as StemNode;
  const stillGrowsOn = (children.get(parent.id) ?? []).some((id) => !removed.has(id));
  if (!stillGrowsOn) {
    // The stem now ends here, so this bud takes over as the growing tip.
    parent.bud = 'tip';
    parent.budPressure = 0;
  } else if (parent.parent !== null) {
    parent.bud = 'dormant';
    parent.budPressure = Math.max(parent.budPressure, branchThreshold(plant.genes.seed, parent.id));
  }

  // Buds a little further down get a nudge; some of them break too.
  let below = parent.parent === null ? undefined : byId.get(parent.parent);
  for (const boost of BRANCH.wakeBoosts) {
    while (below && below.bud !== 'dormant') {
      below = below.parent === null ? undefined : byId.get(below.parent);
    }
    if (!below) break;
    below.budPressure += boost;
    below = below.parent === null ? undefined : byId.get(below.parent);
  }
}
