/** Getting at localStorage, which some browsers block entirely. */
import type { KeyValueStorage } from '../core';
import { SAVE_KEY } from '../save';

/**
 * The browser's storage, or, if it can't even be read, a stand-in that reads as
 * empty and refuses writes. That way the game still runs, says it can't save,
 * and never writes over a save it couldn't see.
 */
export function openStorage(get: () => KeyValueStorage): KeyValueStorage {
  try {
    const storage = get();
    storage.getItem(SAVE_KEY);
    return storage;
  } catch {
    return {
      getItem: () => null,
      setItem: () => {
        throw new Error('Storage is not available');
      },
      removeItem: () => {},
    };
  }
}
