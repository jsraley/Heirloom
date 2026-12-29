import { describe, expect, it } from 'vitest';
import { AUTOSAVE_MS, shouldAutosave, shouldSimulate, SIM_INTERVAL_MS } from './autosave';

describe('loop timing', () => {
  it('autosaves first time, then once per interval', () => {
    expect(shouldAutosave(null, 0)).toBe(true);
    expect(shouldAutosave(100, 100 + AUTOSAVE_MS - 1)).toBe(false);
    expect(shouldAutosave(100, 100 + AUTOSAVE_MS)).toBe(true);
  });

  it('simulates only once enough game time has passed', () => {
    expect(shouldSimulate(1000, 1000 + SIM_INTERVAL_MS - 1)).toBe(false);
    expect(shouldSimulate(1000, 1000 + SIM_INTERVAL_MS)).toBe(true);
    expect(shouldSimulate(5000, 1000)).toBe(false);
  });
});
