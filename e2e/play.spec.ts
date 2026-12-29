import { button, canvas, expect, isPainted, openPlant, openWithSave } from './support';
import { readPlant, readSave, seededSave, sill, test } from './support';

test('first launch shows a starter plant', async ({ page }) => {
  await page.goto('./');
  await expect(sill(page)).toBeVisible();
  await expect(page.locator('[data-plant]')).toHaveCount(1);
  await expect(page.locator('li[data-kind="locked"]')).toHaveCount(4);

  const save = await readSave(page);
  expect(save.plants).toHaveLength(1);
  expect(save.plants[0]?.ageHours).toBeLessThan(0.1);

  await openPlant(page);
  await expect(page.getByRole('heading', { name: save.plants[0]?.name ?? '' })).toBeVisible();
  await expect.poll(() => isPainted(page)).toBe(true);
});

test('opening the plant and watering it', async ({ page }) => {
  const thirsty = seededSave();
  const condition = thirsty.plants[0]?.condition;
  if (condition) condition.soilMoisture = 0.1;
  await openWithSave(page, thirsty);
  await openPlant(page);

  await button(page, 'Water').click();
  await expect
    .poll(async () => (await readPlant(page)).condition.soilMoisture)
    .toBeGreaterThan(0.3);

  await button(page, 'Back to the sill').click();
  await expect(sill(page)).toBeVisible();
});

test('rotating turns the pot, and back again', async ({ page }) => {
  await openWithSave(page, seededSave());
  await openPlant(page);
  const { facing } = (await readPlant(page)).pot;

  await button(page, 'Rotate').click();
  await expect.poll(async () => (await readPlant(page)).pot.facing).toBe(-facing);
  await button(page, 'Rotate').click();
  await expect.poll(async () => (await readPlant(page)).pot.facing).toBe(facing);
});

/** Taps spread over the canvas, nearest the middle first, close enough not to miss a stem. */
function tapPoints({ width, height }: { width: number; height: number }) {
  const points = [];
  for (let y = 8; y < height; y += 16) {
    for (let x = 8; x < width; x += 16) points.push({ x, y });
  }
  const fromMiddle = (p: { x: number; y: number }) => Math.hypot(p.x - width / 2, p.y - height / 2);
  return points.sort((a, b) => fromMiddle(a) - fromMiddle(b));
}

test('clicking a stem snips it, but only in prune mode', async ({ page }) => {
  test.slow();
  const save = seededSave();
  const nodes = async () => (await readPlant(page)).structure.nodes.length;
  await openWithSave(page, save);
  await openPlant(page);
  await expect.poll(() => isPainted(page)).toBe(true);
  const before = await nodes();

  await button(page, 'Prune').click();
  await expect(button(page, 'Done pruning')).toHaveAttribute('aria-pressed', 'true');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('The canvas has no size');

  // Where the stems are depends on the plant and the screen, so tap around
  // until something is cut.
  let hit: { x: number; y: number } | undefined;
  for (const position of tapPoints(box)) {
    await canvas(page).click({ position });
    if ((await nodes()) < before) {
      hit = position;
      break;
    }
  }
  if (!hit) throw new Error('No tap cut anything');

  await button(page, 'Done pruning').click();
  await expect(button(page, 'Prune')).toHaveAttribute('aria-pressed', 'false');

  // The same tap on the same plant does nothing without prune mode.
  await openWithSave(page, save);
  await openPlant(page);
  await expect.poll(() => isPainted(page)).toBe(true);
  await canvas(page).click({ position: hit });
  expect(await nodes()).toBe(before);
});

test('reloading keeps the plant and its care', async ({ page }) => {
  await page.goto('./');
  await openPlant(page);
  await button(page, 'Rotate').click();
  const before = await readPlant(page);

  await page.reload();
  await expect(page.locator('[data-plant]')).toHaveAttribute('data-plant', before.id);
  const after = await readPlant(page);
  expect(after.genes).toEqual(before.genes);
  expect(after.name).toBe(before.name);
  expect(after.pot.facing).toBe(before.pot.facing);
});

test('an accidental repot can be undone', async ({ page }) => {
  await openWithSave(page, seededSave());
  await openPlant(page);
  const size = (await readPlant(page)).pot.size;

  await button(page, 'Repot').click();
  await expect.poll(async () => (await readPlant(page)).pot.size).toBe(size + 1);
  await expect(page.getByRole('status').getByText('Repotted.')).toBeVisible();

  await button(page, 'Undo').click();
  await expect.poll(async () => (await readPlant(page)).pot.size).toBe(size);
  await expect(button(page, 'Undo')).toBeHidden();
});
