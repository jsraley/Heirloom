import { expect, openPlant, openWithSave, readSave, seededSave, test } from './support';
import { button } from './support';

const unlocked = async (page: Parameters<typeof readSave>[0]) =>
  (await readSave(page)).windowsill.slots.map((slot) => slot.unlocked);

// Task 2C (#22): spot 2 for a grown plant, spot 3 for a first cutting taken.
test('a grown plant, then a first cutting, each unlock another pot', async ({ page }) => {
  // The seeded plant is already grown, so spot 2 opens as the game starts.
  await openWithSave(page, seededSave());
  await expect(page.getByText(/A new pot is yours: spot 2/)).toBeVisible();
  expect(await unlocked(page)).toEqual([true, true, false, false, false]);

  await openPlant(page);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, 'Share').click();
  await page.locator('[data-share="cutting"]').click();

  await expect.poll(() => unlocked(page)).toEqual([true, true, true, false, false]);
  await expect(page.getByText(/A new pot is yours: spot 3/)).toBeVisible();
});
