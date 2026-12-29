import { expect, HOUR_MS, openPlant, openWithSave, readPlant, readSave } from './support';
import { seededSave, test } from './support';

test('time since the last visit is caught up on opening', async ({ page }) => {
  const save = seededSave({ hoursAgo: 12 });
  const age = save.plants[0]?.ageHours ?? 0;
  const moisture = save.plants[0]?.condition.soilMoisture ?? 0;
  await openWithSave(page, save);
  await openPlant(page);

  const plant = await readPlant(page);
  expect(plant.ageHours).toBeCloseTo(age + 12, 1);
  expect(plant.condition.soilMoisture).toBeLessThan(moisture);
});

test('closing the game and coming back the next day ages the plant', async ({ context, page }) => {
  await page.goto('./');
  await expect(page.locator('[data-plant]')).toBeVisible();
  const planted = await readSave(page);
  await page.close();

  const later = await context.newPage();
  await later.clock.install({ time: planted.lastSimulatedAt + 24 * HOUR_MS });
  await later.goto('./');
  await expect(later.locator('[data-plant]')).toHaveAttribute(
    'data-plant',
    planted.plants[0]?.id ?? '',
  );
  expect((await readPlant(later)).ageHours).toBeCloseTo(24, 1);
});
