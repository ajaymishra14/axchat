import { supabase } from './supabase';

interface CacheEntry {
  url: string;
  expiresAt: number;
}

const TTL_MS = 45 * 60 * 1000; // Cache 45m for 60m signed URLs
const MAX_ENTRIES = 500;
const urlCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<string | null>>();

function cacheKey(bucket: string, path: string): string {
  return `${bucket}:${path}`;
}

function setCached(bucket: string, path: string, url: string): void {
  if (urlCache.size >= MAX_ENTRIES) {
    const oldest = urlCache.keys().next().value;
    if (oldest) urlCache.delete(oldest);
  }
  urlCache.set(cacheKey(bucket, path), { url, expiresAt: Date.now() + TTL_MS });
}

export function getCachedSignedUrlSync(bucket: string, path: string): string | null {
  const entry = urlCache.get(cacheKey(bucket, path));
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    urlCache.delete(cacheKey(bucket, path));
    return null;
  }
  return entry.url;
}

/**
 * Fetches a single signed URL with TTL caching and in-flight deduplication.
 */
export async function getSignedUrlCached(bucket: string, path: string): Promise<string | null> {
  const cached = getCachedSignedUrlSync(bucket, path);
  if (cached) return cached;
  if (!supabase) return null;

  const key = cacheKey(bucket, path);
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = supabase.storage
    .from(bucket)
    .createSignedUrl(path, 3600)
    .then(({ data }) => {
      inflight.delete(key);
      if (data?.signedUrl) {
        setCached(bucket, path, data.signedUrl);
        return data.signedUrl;
      }
      return null;
    })
    .catch(() => {
      inflight.delete(key);
      return null;
    });

  inflight.set(key, promise);
  return promise;
}

/**
 * Pre-warms many signed URLs in a SINGLE batched HTTP request per bucket
 * (eliminates N+1 Storage API requests when opening media-heavy chats).
 */
export async function primeSignedUrls(
  items: Array<{ storage_bucket: string; storage_path: string }>,
): Promise<void> {
  if (!supabase || items.length === 0) return;
  const byBucket = new Map<string, string[]>();

  for (const item of items) {
    if (getCachedSignedUrlSync(item.storage_bucket, item.storage_path)) continue;
    const list = byBucket.get(item.storage_bucket) ?? [];
    if (!list.includes(item.storage_path)) list.push(item.storage_path);
    byBucket.set(item.storage_bucket, list);
  }

  await Promise.all(
    Array.from(byBucket.entries()).map(async ([bucket, paths]) => {
      if (paths.length === 0) return;
      try {
        const { data } = await supabase!.storage.from(bucket).createSignedUrls(paths, 3600);
        for (const row of data ?? []) {
          if (row.path && row.signedUrl) {
            setCached(bucket, row.path, row.signedUrl);
          }
        }
      } catch {
        // fallback to individual fetches lazily
      }
    }),
  );
}
