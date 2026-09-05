import { getRedisClient } from './aiCache';

/* -------------------------------------------------------------------------
   Tier 1: In-Memory Model Cooldown Registry (Process Level, 0ms lookup)
   ------------------------------------------------------------------------- */
const memoryCooldowns = new Map<string, number>();

const DEFAULT_COOLDOWN_SECONDS = 60; // 1 minute cooldown on 429
const MAX_COOLDOWN_SECONDS = 300;     // 5 minutes max cooldown

/**
 * Detects if an error is a Rate Limit (429), Quota Exceeded, or Overloaded/Throttled error.
 */
export function isRateLimitError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  const status = (err as any)?.status || (err as any)?.statusCode || (err as any)?.response?.status;

  return (
    status === 429 ||
    status === 503 ||
    status === 529 ||
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('rate_limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota exceeded') ||
    msg.includes('insufficient_quota') ||
    msg.includes('throttled') ||
    msg.includes('modelthrottled') ||
    msg.includes('resource_exhausted') ||
    msg.includes('overloaded') ||
    msg.includes('capacity')
  );
}

/**
 * Checks if a model is currently in cooldown (rate-limited).
 */
export function isModelAvailable(modelId: string): boolean {
  const expiresAt = memoryCooldowns.get(modelId);
  if (expiresAt && expiresAt > Date.now()) {
    return false;
  }
  if (expiresAt) {
    memoryCooldowns.delete(modelId);
  }
  return true;
}

/**
 * Places a model into the temporary Cooldown Pool.
 */
export async function placeModelInCooldown(
  modelId: string,
  cooldownSeconds: number = DEFAULT_COOLDOWN_SECONDS
): Promise<void> {
  const duration = Math.min(cooldownSeconds, MAX_COOLDOWN_SECONDS);
  const unblockTime = Date.now() + duration * 1000;

  // 1. Set in memory
  memoryCooldowns.set(modelId, unblockTime);
  console.warn(
    `[Circuit Breaker] Model "${modelId}" hit rate limit. Placed in cooldown for ${duration}s (until ${new Date(unblockTime).toLocaleTimeString()}).`
  );

  // 2. Set in Redis (distributed across instances)
  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(`wtdn:cooldown:${modelId}`, unblockTime, { ex: duration });
    } catch {}
  }
}

/**
 * Checks distributed Redis to refresh memory cooldowns on startup/cold starts.
 */
export async function syncModelCooldown(modelId: string): Promise<boolean> {
  if (!isModelAvailable(modelId)) return false;

  const redis = getRedisClient();
  if (redis) {
    try {
      const remoteExpiry = await redis.get<number>(`wtdn:cooldown:${modelId}`);
      if (remoteExpiry && remoteExpiry > Date.now()) {
        memoryCooldowns.set(modelId, remoteExpiry);
        return false;
      }
    } catch {}
  }

  return true;
}

/**
 * Filters a list of model candidates to only those that are currently healthy and ready.
 */
export function filterAvailableModels(models: string[]): string[] {
  return models.filter((m) => isModelAvailable(m));
}
