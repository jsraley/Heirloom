/** Shared fixtures and helpers. The save in localStorage is how tests see game state. */
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
import { HOUR_MS, type PlantState, type SaveFile } from '../src/core';
import { allFixtures } from '../src/core/fixtures';

export { expect, HOUR_MS };

const SAVE_KEY = 'heirloom:save';

/** Fails the test if any page of the context logs an error or throws. */
export function watchErrors(context: BrowserContext, errors: string[]): void {
  context.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  context.on('weberror', (webError) => errors.push(String(webError.error())));
}

export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ context }, use) => {
      const errors: string[] = [];
      watchErrors(context, errors);
      await use(errors);
      expect(errors, 'console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export async function readSave(page: Page): Promise<SaveFile> {
  const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  if (text === null) throw new Error('There is no save');
  return JSON.parse(text) as SaveFile;
}

export async function readPlant(page: Page): Promise<PlantState> {
  const plant = (await readSave(page)).plants[0];
  if (!plant) throw new Error('The save has no plant');
  return plant;
}

export interface SeedOptions {
  plant?: Partial<PlantState>;
  /** How long ago the game was last open. */
  hoursAgo?: number;
  /** Number of unlocked pots; the plant is in the first. */
  unlocked?: number;
}

/** A save with one grown, healthy plant (from the core fixtures) in the first pot. */
export function seededSave({ plant, hoursAgo = 0, unlocked = 1 }: SeedOptions = {}): SaveFile {
  // The fixtures use a test species, which the game doesn't know.
  const grown: PlantState = {
    ...structuredClone(allFixtures.healthy),
    speciesId: 'tumbleheart',
    ...plant,
  };
  const then = Date.now() - hoursAgo * HOUR_MS;
  return {
    formatVersion: grown.formatVersion,
    player: { id: grown.growerId, displayName: grown.growerName },
    windowsill: {
      slots: [0.55, 0.7, 0.9, 0.65, 0.3].map((light, i) => ({
        light,
        lightSide: i < 3 ? 1 : -1,
        unlocked: i < unlocked,
        plantId: i === 0 ? grown.id : null,
      })),
    },
    plants: [grown],
    lastSimulatedAt: then,
    createdAt: then,
  };
}

/**
 * Stores `save` and then opens the game. Written from a static file on the same
 * origin: a running game would save over it as the page unloads.
 */
export async function openWithSave(page: Page, save: SaveFile, url = './'): Promise<void> {
  await page.goto('./manifest.webmanifest');
  await page.evaluate(([key, text]) => localStorage.setItem(key, text), [
    SAVE_KEY,
    JSON.stringify(save),
  ] as const);
  await page.goto(url);
}

export const sill = (page: Page) => page.getByRole('main', { name: 'Windowsill' });
export const canvas = (page: Page) => page.locator('canvas');
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export async function openPlant(page: Page): Promise<void> {
  await page.locator('[data-plant]').first().click();
  await expect(canvas(page)).toBeVisible();
}

/** True once something has been painted on the plant canvas. */
export const isPainted = (page: Page): Promise<boolean> =>
  canvas(page).evaluate((element: HTMLCanvasElement) => {
    const data = element.getContext('2d')?.getImageData(0, 0, element.width, element.height).data;
    return !!data && data.some((value, i) => i % 4 === 3 && value > 0);
  });
