/** A short celebration drawn over the plant: a soft glow and petals or sparkles. */

export type EffectKind = 'bloom' | 'rare';

export const EFFECT_SECONDS = 6;

const COLOURS: Record<EffectKind, { glow: string; bits: readonly string[] }> = {
  bloom: { glow: '#ffd9e6', bits: ['#f4a6c0', '#ffd1dc', '#fff0f4'] },
  rare: { glow: '#ffe9a3', bits: ['#e6b422', '#ffe27a', '#fff6cc'] },
};

const PIECES = 28;

/** A fixed, well-spread value in 0..1 for piece `i`. */
const spread = (i: number, k: number): number => (i * k) % 1;

/**
 * `elapsed` is in seconds. With `still` (reduced motion) nothing moves: the glow
 * and pieces simply show until the effect ends.
 */
export function paintEffect(
  ctx: CanvasRenderingContext2D,
  kind: EffectKind,
  elapsed: number,
  size: { width: number; height: number },
  still: boolean,
): void {
  const { width, height } = size;
  const colours = COLOURS[kind];
  const fade = still ? 1 : Math.max(0, Math.min(1, elapsed * 2, EFFECT_SECONDS - elapsed));
  const unit = Math.min(width, height) / 100;
  ctx.save();
  // Layered faint discs read as a glow.
  ctx.fillStyle = colours.glow;
  ctx.globalAlpha = 0.09 * fade;
  for (const radius of [22, 32, 42]) {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, radius * unit, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.85 * fade;
  const time = still ? 0 : elapsed;
  for (let i = 0; i < PIECES; i++) {
    const fall = (spread(i, 0.618) + time * (0.08 + 0.08 * spread(i, 0.37))) % 1;
    const sway = Math.sin(time * 2 + i) * 3 * unit;
    const x = spread(i, 0.755) * width + sway;
    ctx.fillStyle = colours.bits[i % colours.bits.length] ?? colours.glow;
    ctx.beginPath();
    ctx.ellipse(x, fall * height, 1.8 * unit, 1 * unit, i + time, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
