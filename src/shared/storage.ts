import { STORAGE_KEYS } from './constants';
import type { MeaningResponse } from './types';

interface CacheEntry {
  key: string;
  meaning: string;
  timestamp: number;
}

const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_MAX_ENTRIES = 100;

// Check if chrome.storage is available (not available in offscreen documents)
function isStorageAvailable(): boolean {
  return typeof chrome !== 'undefined' && chrome.storage?.local !== undefined;
}

function createCacheKey(text: string, context: string): string {
  return `${text.toLowerCase().trim()}::${context.slice(0, 100).toLowerCase().trim()}`;
}

export async function getCachedMeaning(
  text: string,
  context: string
): Promise<MeaningResponse | null> {
  if (!isStorageAvailable()) {
    return null;
  }

  const key = createCacheKey(text, context);

  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CACHE);
    const cache: CacheEntry[] = result[STORAGE_KEYS.CACHE] || [];

    const entry = cache.find((e) => e.key === key);
    if (entry && Date.now() - entry.timestamp < CACHE_MAX_AGE_MS) {
      return { meaning: entry.meaning, cached: true };
    }
  } catch (error) {
    console.error('[Sense] Cache read error:', error);
  }

  return null;
}

export async function setCachedMeaning(
  text: string,
  context: string,
  meaning: string
): Promise<void> {
  if (!isStorageAvailable()) {
    return;
  }

  const key = createCacheKey(text, context);

  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CACHE);
    let cache: CacheEntry[] = result[STORAGE_KEYS.CACHE] || [];

    // Remove old entry if exists
    cache = cache.filter((e) => e.key !== key);

    // Add new entry
    cache.unshift({
      key,
      meaning,
      timestamp: Date.now(),
    });

    // Trim to max entries
    if (cache.length > CACHE_MAX_ENTRIES) {
      cache = cache.slice(0, CACHE_MAX_ENTRIES);
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.CACHE]: cache });
  } catch (error) {
    console.error('[Sense] Cache write error:', error);
  }
}
