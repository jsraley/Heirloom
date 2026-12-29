/** Notices blooms, rare traits and new pots, and celebrates each one once. */
import type { KeyValueStorage, PlantId, PlantState, SaveFile } from '../core';
import { createMomentMemory, emptyRecord, type MomentRecord } from './momentRecord';
import { revealMutation } from './mutationReveal';
import { EFFECT_SECONDS, paintEffect, type EffectKind } from './petals';

/** Plants that have bloomed since the count in `celebrated`. */
export function newBlooms(
  plants: readonly PlantState[],
  celebrated: Readonly<Record<PlantId, number>>,
): PlantState[] {
  return plants.filter((p) => p.flowering.bloomCount > (celebrated[p.id] ?? 0));
}

const UNLOCK_REASONS = [
  '',
  'Your plant is all grown up.',
  'For your first cutting.',
  'For your first flower.',
  'For all your gardening.',
];

export interface MomentOptions {
  storage: KeyValueStorage;
  announce(message: string): void;
  reducedMotion(): boolean;
}

export interface Moments {
  /**
   * Call once at start-up, before catching up. A new game starts with nothing
   * celebrated. A save with no record yet predates moments: what it already
   * holds is old news, so it is remembered without being announced.
   */
  begin(save: SaveFile, isNew: boolean): void;
  /**
   * Announces whatever is new in the save. `away` says these happened while the
   * player wasn't looking.
   */
  check(save: SaveFile, away: boolean): void;
  /** Draws a waiting celebration for this plant. `time` is in seconds. */
  paint(
    ctx: CanvasRenderingContext2D,
    plantId: PlantId,
    size: { width: number; height: number },
    time: number,
  ): void;
}

export function createMoments(options: MomentOptions): Moments {
  const memory = createMomentMemory(options.storage);
  /** Celebrations not yet seen: they start when the plant is first drawn. */
  const effects = new Map<PlantId, { kind: EffectKind; startedAt: number | null }>();
  const celebrate = (plantId: PlantId, kind: EffectKind) =>
    effects.set(plantId, { kind, startedAt: null });

  return {
    begin(save, isNew) {
      if (isNew) {
        memory.write(emptyRecord(save.player.id));
        return;
      }
      if (memory.has(save.player.id)) return;
      memory.write({
        player: save.player.id,
        blooms: Object.fromEntries(save.plants.map((p) => [p.id, p.flowering.bloomCount])),
        revealed: save.plants.filter((p) => p.generation >= 1).map((p) => p.id),
        slots: save.windowsill.slots.flatMap((slot, i) => (slot.unlocked ? [i] : [])),
      });
    },

    check(save, away) {
      const record = memory.read(save.player.id);
      const next: MomentRecord = {
        ...record,
        blooms: { ...record.blooms },
        revealed: [...record.revealed],
        slots: [...record.slots],
      };
      const messages: string[] = [];

      for (const plant of save.plants) {
        if (next.revealed.includes(plant.id)) continue;
        const parentId = plant.lineage[0]?.plantId;
        const reveal = revealMutation(
          plant,
          save.plants.find((p) => p.id === parentId),
        );
        if (!reveal) continue;
        messages.push(reveal.message);
        next.revealed.push(plant.id);
        celebrate(plant.id, 'rare');
      }

      for (const plant of newBlooms(save.plants, record.blooms)) {
        messages.push(
          away ? `While you were away, ${plant.name} bloomed!` : `${plant.name} is blooming!`,
        );
        next.blooms[plant.id] = plant.flowering.bloomCount;
        celebrate(plant.id, 'bloom');
      }

      save.windowsill.slots.forEach((slot, i) => {
        if (i === 0 || !slot.unlocked || next.slots.includes(i)) return;
        messages.push(`A new pot is yours: spot ${i + 1}. ${UNLOCK_REASONS[i] ?? ''}`.trim());
        next.slots.push(i);
      });

      if (messages.length === 0) return;
      memory.write(next);
      messages.forEach((message) => options.announce(message));
    },

    paint(ctx, plantId, size, time) {
      const effect = effects.get(plantId);
      if (!effect) return;
      effect.startedAt ??= time;
      const elapsed = time - effect.startedAt;
      if (elapsed >= EFFECT_SECONDS) effects.delete(plantId);
      else paintEffect(ctx, effect.kind, elapsed, size, options.reducedMotion());
    },
  };
}
