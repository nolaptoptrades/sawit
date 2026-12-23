import { GameState } from './types';

const DB_NAME = 'sawit_tycoon_db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const AUTOSAVE_KEY = 'autosave';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveGameState(state: GameState): Promise<void> {
  const db = await openDatabase();
  const payload: GameState = {
    ...state,
    lastSavedAt: Date.now()
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(payload, AUTOSAVE_KEY);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save game state'));
    };
  });
}

export async function loadGameState(): Promise<GameState | null> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(AUTOSAVE_KEY);

      req.onsuccess = () => {
        db.close();
        const result = req.result as GameState | undefined;
        resolve(result ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Failed to load game state'));
      };
    });
  } catch {
    return null;
  }
}

export async function clearSavedGame(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(AUTOSAVE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Failed to clear save'));
      };
    });
  } catch {
    // ignore storage errors on reset
  }
}
