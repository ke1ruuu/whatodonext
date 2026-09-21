import { Redis } from '@upstash/redis';
import { createHash } from 'crypto';
import { GoalBrief } from '@/lib/goalInterview';

/* -------------------------------------------------------------------------
   Tier 1: High-Speed In-Memory Cache (Process Level, < 0.1ms)
   ------------------------------------------------------------------------- */
interface MemoryCacheEntry {
  data: any;
  expiresAt: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();
const MAX_MEMORY_ENTRIES = 1000;

function cleanMemoryCache() {
  const now = Date.now();
  if (memoryCache.size > MAX_MEMORY_ENTRIES) {
    for (const [k, v] of memoryCache.entries()) {
      if (v.expiresAt <= now) {
        memoryCache.delete(k);
      }
    }
  }
}

/* -------------------------------------------------------------------------
   Tier 2: Upstash Distributed Redis Backend (< 15ms)
   ------------------------------------------------------------------------- */
let redisClient: Redis | null = null;
let isRedisChecked = false;

export function getRedisClient(): Redis | null {
  if (isRedisChecked) return redisClient;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (url && token) {
    try {
      redisClient = new Redis({ url, token });
    } catch (err) {
      console.warn('[AI Cache] Failed to initialize Upstash Redis:', err);
      redisClient = null;
    }
  } else {
    redisClient = null;
  }

  isRedisChecked = true;
  return redisClient;
}

/* -------------------------------------------------------------------------
   Cache Layer TTL Policies (in seconds)
   ------------------------------------------------------------------------- */
export const CACHE_TTL = {
  CONTEXT: 60 * 60 * 24 * 30,     // 30 days (Immutable prompt & schema context)
  RESULT: 60 * 60 * 24 * 7,       // 7 days (Exact structured model results)
  SEMANTIC: 60 * 60 * 24 * 14,    // 14 days (Normalized intent clusters)
  SESSION: 60 * 60 * 24,          // 24 hours (Conversational drafts & multi-turn state)
};

/* -------------------------------------------------------------------------
   1. CONTEXT CACHE LAYER (`wtdn:ctx:<hash>`)
   Caches static system prompts, domain guidelines, and pre-tokenized schema instructions.
   ------------------------------------------------------------------------- */
export async function getCachedContext(contextKey: string): Promise<string | null> {
  const key = `wtdn:ctx:${createHash('sha256').update(contextKey).digest('hex').slice(0, 24)}`;
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > Date.now()) return mem.data;

  const redis = getRedisClient();
  if (redis) {
    try {
      const val = await redis.get<string>(key);
      if (val) {
        memoryCache.set(key, { data: val, expiresAt: Date.now() + 1000 * 60 * 60 });
        return val;
      }
    } catch {}
  }
  return null;
}

export async function setCachedContext(contextKey: string, content: string): Promise<void> {
  const key = `wtdn:ctx:${createHash('sha256').update(contextKey).digest('hex').slice(0, 24)}`;
  cleanMemoryCache();
  memoryCache.set(key, { data: content, expiresAt: Date.now() + CACHE_TTL.CONTEXT * 1000 });

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, content, { ex: CACHE_TTL.CONTEXT });
    } catch {}
  }
}

/* -------------------------------------------------------------------------
   2. RESULT / EXACT CACHE LAYER (`wtdn:res:<taskType>:<hash>`)
   Stores exact input-to-output pairs for expensive AI roadmap generation & breakdown.
   ------------------------------------------------------------------------- */
export function generateResultKey(taskType: string, payload: unknown): string {
  const normalized = typeof payload === 'string'
    ? payload.toLowerCase().trim().replace(/\s+/g, ' ')
    : JSON.stringify(payload);

  const hash = createHash('sha256').update(normalized).digest('hex').slice(0, 32);
  return `wtdn:res:${taskType}:${hash}`;
}

export async function getCachedResult<T>(taskType: string, payload: unknown): Promise<T | null> {
  const key = generateResultKey(taskType, payload);
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > Date.now()) return mem.data as T;

  const redis = getRedisClient();
  if (redis) {
    try {
      const data = await redis.get<T>(key);
      if (data) {
        memoryCache.set(key, { data, expiresAt: Date.now() + 1000 * 60 * 60 });
        return data;
      }
    } catch {}
  }
  return null;
}

export async function setCachedResult<T>(
  taskType: string,
  payload: unknown,
  data: T,
  ttlSeconds: number = CACHE_TTL.RESULT
): Promise<void> {
  const key = generateResultKey(taskType, payload);
  cleanMemoryCache();
  memoryCache.set(key, { data, expiresAt: Date.now() + ttlSeconds * 1000 });

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, data, { ex: ttlSeconds });
    } catch {}
  }
}

/* -------------------------------------------------------------------------
   3. SEMANTIC INTENT CACHE LAYER (`wtdn:sem:<category>:<fingerprint>`)
   Normalizes intent stems (strips stop words, sorts core keywords) to reuse
   high-quality roadmaps across synonymous phrasing.
   ------------------------------------------------------------------------- */
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'to', 'for', 'in', 'on', 'with', 'at', 'by',
  'from', 'of', 'how', 'i', 'want', 'need', 'like', 'my', 'me', 'our', 'is',
  'build', 'create', 'make', 'start', 'launch', 'run', 'learn', 'write'
]);

export function extractSemanticFingerprint(prompt: string, category: string): string {
  const tokens = prompt
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w))
    .sort();

  const fingerprint = tokens.join('_') || 'generic';
  return `wtdn:sem:${category}:${fingerprint}`;
}

export async function getCachedSemantic<T>(prompt: string, category: string): Promise<T | null> {
  const key = extractSemanticFingerprint(prompt, category);
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > Date.now()) return mem.data as T;

  const redis = getRedisClient();
  if (redis) {
    try {
      const data = await redis.get<T>(key);
      if (data) {
        memoryCache.set(key, { data, expiresAt: Date.now() + 1000 * 60 * 60 });
        return data;
      }
    } catch {}
  }
  return null;
}

export async function setCachedSemantic<T>(
  prompt: string,
  category: string,
  data: T,
  ttlSeconds: number = CACHE_TTL.SEMANTIC
): Promise<void> {
  const key = extractSemanticFingerprint(prompt, category);
  cleanMemoryCache();
  memoryCache.set(key, { data, expiresAt: Date.now() + ttlSeconds * 1000 });

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, data, { ex: ttlSeconds });
    } catch {}
  }
}

/* -------------------------------------------------------------------------
   4. SESSION & STATE CACHE LAYER (`wtdn:sess:<sessionId>`)
   Holds an in-progress intake brief so a reload does not lose the
   conversation. Nothing calls these yet; they are wired for the moment the
   interview needs to survive a refresh.
   ------------------------------------------------------------------------- */
export async function getSessionBrief(sessionId: string): Promise<GoalBrief | null> {
  const key = `wtdn:sess:${sessionId}`;
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > Date.now()) return mem.data as GoalBrief;

  const redis = getRedisClient();
  if (redis) {
    try {
      const brief = await redis.get<GoalBrief>(key);
      if (brief) {
        memoryCache.set(key, { data: brief, expiresAt: Date.now() + 1000 * 60 * 30 });
        return brief;
      }
    } catch {}
  }
  return null;
}

export async function setSessionBrief(sessionId: string, brief: GoalBrief): Promise<void> {
  const key = `wtdn:sess:${sessionId}`;
  cleanMemoryCache();
  memoryCache.set(key, { data: brief, expiresAt: Date.now() + CACHE_TTL.SESSION * 1000 });

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(key, brief, { ex: CACHE_TTL.SESSION });
    } catch {}
  }
}

export async function clearSessionBrief(sessionId: string): Promise<void> {
  const key = `wtdn:sess:${sessionId}`;
  memoryCache.delete(key);

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.del(key);
    } catch {}
  }
}
