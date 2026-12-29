import { button, expect, openPlant, openWithSave, readSave, seededSave, test } from './support';

// Waits for Task 2C (#22) for the unlock rules, and Task 2B (#21) for cuttings.
// "First cutting" is the plan's example milestone; change this to 2C's rule.
test.fixme('a first cutting unlocks another pot', async ({ page }) => {
  await openWithSave(page, seededSave());
  await expect(page.locator('li[data-kind="locked"]')).toHaveCount(4);
  await openPlant(page);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await button(page, 'Share').click();
  await page.locator('[data-share="cutting"]').click();
  await page.keyboard.press('Escape');
  await button(page, 'Back to the sill').click();

  await expect(page.locator('li[data-kind="locked"]')).toHaveCount(3);
  await expect(page.locator('li[data-kind="empty"]')).toHaveCount(1);
  const save = await readSave(page);
  expect(save.windowsill.slots.filter((slot) => slot.unlocked)).toHaveLength(2);
});
