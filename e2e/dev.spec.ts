import { button, expect, openWithSave, readPlant, readSave, seededSave, test } from './support';

test('the dev tools are hidden without ?dev', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('[data-plant]')).toBeVisible();
  await expect(page.getByText('Dev tools')).toBeHidden();
});

test('the skip controls move time forward', async ({ page }) => {
  const save = seededSave();
  const age = save.plants[0]?.ageHours ?? 0;
  await openWithSave(page, save, './?dev');
  await page.getByText('Dev tools').click();

  let skipped = 0;
  for (const hours of [1, 6, 24]) {
    await button(page, `Skip ${hours}h`).click();
    skipped += hours;
    await expect.poll(async () => (await readPlant(page)).ageHours).toBeCloseTo(age + skipped, 1);
  }

  // Skipped time stays skipped: it is not simulated again after a reload.
  await page.reload();
  await expect(page.locator('[data-plant]')).toBeVisible();
  expect((await readPlant(page)).ageHours).toBeCloseTo(age + skipped, 1);
});

test('the time speed control makes the plant age faster', async ({ page }) => {
  const save = seededSave();
  const age = save.plants[0]?.ageHours ?? 0;
  await openWithSave(page, save, './?dev');
  await page.getByText('Dev tools').click();
  await page.getByLabel('Time speed').selectOption('3600');
  // An hour of game time a second; saved on the next action or autosave.
  await expect
    .poll(async () => (await readPlant(page)).ageHours, { timeout: 15_000 })
    .toBeGreaterThan(age + 1);
});

test('reset save needs two taps, then starts a new game', async ({ page }) => {
  await openWithSave(page, seededSave(), './?dev');
  const before = await readSave(page);
  await page.getByText('Dev tools').click();

  await button(page, 'Reset save').click();
  expect((await readSave(page)).player.id).toBe(before.player.id);
  await button(page, 'Tap again to erase everything').click();

  await expect.poll(async () => (await readSave(page)).player.id).not.toBe(before.player.id);
  await expect(page.locator('[data-plant]')).not.toHaveAttribute(
    'data-plant',
    before.plants[0]?.id ?? '',
  );
});
