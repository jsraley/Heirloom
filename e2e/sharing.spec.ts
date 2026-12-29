/** Sharing (Task 2B, #21): cutting and view links between profiles, and pictures. */
import type { Browser, Page } from '@playwright/test';
import { button, expect, openPlant, openWithSave, readPlant, readSave } from './support';
import { seededSave, sill, test, watchErrors } from './support';

/** Copies a share link from the plant's share sheet and returns it. */
async function copyLink(page: Page, kind: 'cutting' | 'view'): Promise<string> {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // Without the phone share sheet, the game has to copy the link.
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await button(page, 'Share').click();
  await page.locator(`[data-share="${kind}"]`).click();
  const read = () => page.evaluate(() => navigator.clipboard.readText());
  await expect.poll(read).toContain(kind === 'cutting' ? '#c=' : '#v=');
  return read();
}

/** A friend: a new browser profile. The runner gives it the project's device settings. */
async function newProfile(browser: Browser, errors: string[]): Promise<Page> {
  const context = await browser.newContext();
  watchErrors(context, errors);
  return context.newPage();
}

async function shareFromSeededPlant(page: Page, kind: 'cutting' | 'view'): Promise<string> {
  await openWithSave(page, seededSave());
  await openPlant(page);
  return copyLink(page, kind);
}

test('taking a cutting gives a link', async ({ page }) => {
  const link = await shareFromSeededPlant(page, 'cutting');
  expect(link).toContain('/Heirloom/');
  expect(link).toMatch(/#c=[\w-]+$/);
});

test('a cutting link opened in a new profile can be planted', async ({
  page,
  browser,
  consoleErrors,
}) => {
  const link = await shareFromSeededPlant(page, 'cutting');
  const parent = await readPlant(page);

  const friend = await newProfile(browser, consoleErrors);
  // A second pot, since a new player's only one holds the starter.
  await openWithSave(friend, seededSave({ unlocked: 2, plant: { id: 'friendPlant1' } }), link);
  const dialog = friend.getByRole('dialog', { name: /plant this cutting/i });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Name your plant').fill('Gift');
  await dialog.getByRole('button', { name: 'Plant it' }).click();

  await expect(friend.locator('[data-plant]')).toHaveCount(2);
  const planted = (await readSave(friend)).plants.find((plant) => plant.name === 'Gift');
  expect(planted?.generation).toBe(parent.generation + 1);
  expect(planted?.lineage[0]?.plantId).toBe(parent.id);
  await friend.context().close();
});

test('a cutting link with no free pot says so', async ({ page, browser, consoleErrors }) => {
  const link = await shareFromSeededPlant(page, 'cutting');

  const friend = await newProfile(browser, consoleErrors);
  // Both unlocked pots are taken, and no milestone unlocks another on opening.
  const full = seededSave({ unlocked: 2, plant: { id: 'friendPlant1' } });
  const [first] = full.plants;
  const [, slot] = full.windowsill.slots;
  if (!first || !slot) throw new Error('The seeded save has no plant or second pot');
  const second = { ...structuredClone(first), id: 'friendPlant2' };
  full.plants.push(second);
  slot.plantId = second.id;
  await openWithSave(friend, full, link);
  const dialog = friend.getByRole('dialog', { name: /plant this cutting/i });
  await expect(dialog).toContainText('there is no room');
  await expect(dialog.getByRole('button', { name: 'Plant it' })).toBeDisabled();
  await friend.context().close();
});

test('a view link shows the plant read-only', async ({ page, browser, consoleErrors }) => {
  const link = await shareFromSeededPlant(page, 'view');
  const shared = await readPlant(page);

  const friend = await newProfile(browser, consoleErrors);
  await friend.goto(link);
  await expect(friend.getByText(shared.name).first()).toBeVisible();
  await expect(friend.getByRole('button', { name: /take a cutting/i })).toBeVisible();
  await expect(button(friend, 'Water')).toBeHidden();
  // Looking at a friend's plant doesn't add it to your sill.
  expect((await readSave(friend)).plants.map((plant) => plant.id)).not.toContain(shared.id);
  await friend.context().close();
});

test('a picture of a plant downloads as a PNG', async ({ page }) => {
  await openWithSave(page, seededSave());
  await openPlant(page);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));
  await button(page, 'Share').click();

  const download = page.waitForEvent('download');
  await page.locator('[data-share="png"]').click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

test('a picture of the windowsill downloads as a PNG', async ({ page }) => {
  await openWithSave(page, seededSave());
  await expect(sill(page)).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined }));

  const download = page.waitForEvent('download');
  await page.locator('[data-action="sill-png"]').click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
});

// Owner decision: a new player arriving with a friend's link gets the cutting
// as their first plant, in place of the starter.
test('a new player arriving with a cutting link plants it as their first plant', async ({
  page,
  browser,
  consoleErrors,
}) => {
  const link = await shareFromSeededPlant(page, 'cutting');
  const parent = await readPlant(page);

  const friend = await newProfile(browser, consoleErrors);
  await friend.goto(link);
  const dialog = friend.getByRole('dialog', { name: /plant this cutting/i });
  await expect(dialog).toBeVisible();
  expect((await readSave(friend)).plants).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Plant it' }).click();

  await expect(friend.locator('[data-plant]')).toHaveCount(1);
  const save = await readSave(friend);
  expect(save.plants[0]?.lineage[0]?.plantId).toBe(parent.id);
  expect(save.windowsill.slots[0]?.plantId).toBe(save.plants[0]?.id);
  await friend.context().close();
});

test('a new player arriving with a view link can take a cutting as their first plant', async ({
  page,
  browser,
  consoleErrors,
}) => {
  const link = await shareFromSeededPlant(page, 'view');
  const shared = await readPlant(page);

  const friend = await newProfile(browser, consoleErrors);
  await friend.goto(link);
  await friend.getByRole('button', { name: 'Take a cutting' }).click();
  const dialog = friend.getByRole('dialog', { name: /plant this cutting/i });
  await dialog.getByRole('button', { name: 'Plant it' }).click();

  await expect(friend.locator('[data-plant]')).toHaveCount(1);
  const save = await readSave(friend);
  expect(save.plants[0]?.lineage[0]?.plantId).toBe(shared.id);
  await friend.context().close();
});
