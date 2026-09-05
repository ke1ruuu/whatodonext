import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { generateObject, generateText } from 'ai';
import { z } from 'zod';
import { Agent, BedrockModel } from '@strands-agents/sdk';
import {
  getCachedResult,
  setCachedResult,
  getCachedSemantic,
  setCachedSemantic,
  CACHE_TTL,
} from '@/lib/aiCache';
import {
  isModelAvailable,
  placeModelInCooldown,
  filterAvailableModels,
  isRateLimitError,
} from '@/lib/modelCircuitBreaker';

/* -------------------------------------------------------------------------
   1. AWS Strands Agents Configuration (Core Primary AI Engine)
   ------------------------------------------------------------------------- */
export const AWS_BEDROCK_MODEL_ID =
  process.env.AWS_BEDROCK_MODEL_ID ||
  process.env.AWS_STRANDS_MODEL ||
  'amazon.nova-micro-v1:0';

export const AWS_REGION =
  process.env.AWS_REGION ||
  process.env.AWS_DEFAULT_REGION ||
  'us-east-1';

export function isAwsStrandsConfigured(): boolean {
  return Boolean(
    (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) ||
    process.env.AWS_PROFILE ||
    process.env.AWS_BEARER_TOKEN_BEDROCK
  );
}

/**
 * Executes prompt using AWS Strands Agent SDK as primary core engine.
 */
export async function invokeAwsStrandsAgent({
  systemPrompt,
  userPrompt,
  modelId = AWS_BEDROCK_MODEL_ID,
}: {
  systemPrompt?: string;
  userPrompt: string;
  modelId?: string;
}): Promise<string> {
  if (!isAwsStrandsConfigured()) {
    throw new Error('AWS credentials not configured in environment');
  }

  const model = new BedrockModel({
    modelId,
    region: AWS_REGION,
  });

  const agent = new Agent({
    model,
    systemPrompt: systemPrompt || 'You are an expert AI planning assistant.',
  });

  const result = await agent.invoke(userPrompt);

  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    if ('text' in result && typeof result.text === 'string') return result.text;
    if ('message' in result && typeof result.message === 'string') return result.message;
    if ('messages' in result && Array.isArray(result.messages) && result.messages.length > 0) {
      const last = result.messages[result.messages.length - 1];
      if (typeof last === 'string') return last;
      if (last && typeof last === 'object' && 'content' in last) {
        if (typeof last.content === 'string') return last.content;
        if (Array.isArray(last.content)) {
          const textBlock = last.content.find((b: any) => b.type === 'text' || 'text' in b);
          if (textBlock && textBlock.text) return textBlock.text;
        }
      }
    }
  }

  return JSON.stringify(result);
}

/* -------------------------------------------------------------------------
   2. OpenRouter Fast Multi-Model Fallback Engine
   ------------------------------------------------------------------------- */
export const OPENROUTER_PRIMARY_MODEL = process.env.OPENROUTER_MODEL || 'openrouter/free';

export const OPENROUTER_FALLBACK_MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'meta-llama/llama-3.2-3b-instruct:free',
  'nvidia/nemotron-3.5-lightning:free',
  'stealth/ox-alpha',
];

let openrouterInstance: ReturnType<typeof createOpenRouter> | null = null;

export function getOpenRouterProvider() {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error('OPENROUTER_API_KEY is not configured in .env.local');
  }
  if (!openrouterInstance) {
    openrouterInstance = createOpenRouter({ apiKey });
  }
  return openrouterInstance;
}

export function getAIModel(modelId: string = OPENROUTER_PRIMARY_MODEL) {
  const provider = getOpenRouterProvider();
  return provider(modelId);
}

/**
 * Adaptive timeout helper to prevent hanging LLM API calls from freezing the UI.
 */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`[Timeout] ${label} exceeded ${ms}ms limit`)), ms)
    ),
  ]);
}

/* -------------------------------------------------------------------------
   3. Unified Orchestrator with Circuit Breaker & Cooldown Manager
   ------------------------------------------------------------------------- */

const PRIMARY_ENGINE_TIMEOUT_MS = 5500;
const FALLBACK_MODEL_TIMEOUT_MS = 4500;

/**
 * Executes structured JSON generation with:
 * 1. Result Exact Cache (< 1ms on memory, < 15ms on Redis)
 * 2. Semantic Intent Cache (fuzzy match across synonymous phrasing)
 * 3. Circuit Breaker pre-filter (skips throttled / rate-limited models instantly)
 * 4. AWS Strands SDK Core Primary Engine (< 2s)
 * 5. OpenRouter multi-model fallback cascade with 4.5s timeouts
 */
export async function executeStructuredTask<T>({
  system,
  prompt,
  schema,
  temperature = 0.2,
  taskType,
  cachePayload,
  semanticCategory,
  semanticPrompt,
  ttlSeconds = CACHE_TTL.RESULT,
}: {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  taskType?: string;
  cachePayload?: unknown;
  semanticCategory?: string;
  semanticPrompt?: string;
  ttlSeconds?: number;
}): Promise<T> {
  // 1. Result Cache Check (Exact Match)
  if (taskType && cachePayload !== undefined) {
    try {
      const cached = await getCachedResult<T>(taskType, cachePayload);
      if (cached) {
        return cached;
      }
    } catch {}
  }

  // 2. Semantic Cache Check (Intent Cluster Match)
  if (semanticCategory && semanticPrompt) {
    try {
      const semanticCached = await getCachedSemantic<T>(semanticPrompt, semanticCategory);
      if (semanticCached) {
        return semanticCached;
      }
    } catch {}
  }

  // 3. Primary Engine: AWS Strands SDK (checked against Circuit Breaker)
  if (isAwsStrandsConfigured() && isModelAvailable(AWS_BEDROCK_MODEL_ID)) {
    try {
      const enhancedPrompt = `${prompt}\n\nIMPORTANT: Return ONLY a valid JSON object matching schema.`;
      const rawOutput = await withTimeout(
        invokeAwsStrandsAgent({
          systemPrompt: system,
          userPrompt: enhancedPrompt,
        }),
        PRIMARY_ENGINE_TIMEOUT_MS,
        'AWS Strands Core Engine'
      );

      const cleanJson = extractJsonFromResponse(rawOutput);
      const parsed = JSON.parse(cleanJson);
      const result = schema.parse(parsed);

      // Store in Result & Semantic caches
      if (taskType && cachePayload !== undefined) {
        setCachedResult(taskType, cachePayload, result, ttlSeconds).catch(() => {});
      }
      if (semanticCategory && semanticPrompt) {
        setCachedSemantic(semanticPrompt, semanticCategory, result, ttlSeconds).catch(() => {});
      }

      return result;
    } catch (awsError) {
      if (isRateLimitError(awsError)) {
        placeModelInCooldown(AWS_BEDROCK_MODEL_ID, 60).catch(() => {});
      }
      console.warn('[Core Engine] AWS Strands skipped/failed, racing OpenRouter fallback:', awsError);
    }
  }

  // 4. Fallback Engine: OpenRouter models (filtering out rate-limited models instantly)
  const allCandidateModels = Array.from(new Set([OPENROUTER_PRIMARY_MODEL, ...OPENROUTER_FALLBACK_MODELS]));
  const healthyModels = filterAvailableModels(allCandidateModels);
  const modelsToTry = healthyModels.length > 0 ? healthyModels : allCandidateModels;

  for (const modelId of modelsToTry) {
    try {
      const model = getAIModel(modelId);
      const { object } = await withTimeout(
        generateObject({
          model,
          schema,
          system,
          prompt,
          temperature,
        }),
        FALLBACK_MODEL_TIMEOUT_MS,
        `OpenRouter Model (${modelId})`
      );

      // Store in Result & Semantic caches
      if (taskType && cachePayload !== undefined) {
        setCachedResult(taskType, cachePayload, object, ttlSeconds).catch(() => {});
      }
      if (semanticCategory && semanticPrompt) {
        setCachedSemantic(semanticPrompt, semanticCategory, object, ttlSeconds).catch(() => {});
      }

      return object;
    } catch (orError) {
      if (isRateLimitError(orError)) {
        placeModelInCooldown(modelId, 60).catch(() => {});
      }
      console.warn(`[Fallback Engine] OpenRouter model ${modelId} failed/timed out, trying next:`, orError);
    }
  }

  throw new Error('All AI providers (AWS Strands core & OpenRouter fallback) failed');
}

/**
 * Executes text generation with Circuit Breaker, Result Cache, AWS Strands, and OpenRouter fallback.
 */
export async function executeTextTask({
  system,
  prompt,
  temperature = 0.3,
  taskType,
  cachePayload,
  ttlSeconds = CACHE_TTL.SESSION,
}: {
  system: string;
  prompt: string;
  temperature?: number;
  taskType?: string;
  cachePayload?: unknown;
  ttlSeconds?: number;
}): Promise<string> {
  // 1. Result Cache Check
  if (taskType && cachePayload !== undefined) {
    try {
      const cached = await getCachedResult<string>(taskType, cachePayload);
      if (cached) {
        return cached;
      }
    } catch {}
  }

  // 2. Primary Engine: AWS Strands SDK
  if (isAwsStrandsConfigured() && isModelAvailable(AWS_BEDROCK_MODEL_ID)) {
    try {
      const textOutput = await withTimeout(
        invokeAwsStrandsAgent({
          systemPrompt: system,
          userPrompt: prompt,
        }),
        PRIMARY_ENGINE_TIMEOUT_MS,
        'AWS Strands Core Text Engine'
      );
      if (textOutput && textOutput.trim().length > 0) {
        const cleaned = textOutput.trim();
        if (taskType && cachePayload !== undefined) {
          setCachedResult(taskType, cachePayload, cleaned, ttlSeconds).catch(() => {});
        }
        return cleaned;
      }
    } catch (awsError) {
      if (isRateLimitError(awsError)) {
        placeModelInCooldown(AWS_BEDROCK_MODEL_ID, 60).catch(() => {});
      }
      console.warn('[Core Engine] AWS Strands text generation failed, cascading to OpenRouter:', awsError);
    }
  }

  // 3. Fallback Engine: OpenRouter multi-model cascade with Circuit Breaker pre-filtering
  const allCandidateModels = Array.from(new Set([OPENROUTER_PRIMARY_MODEL, ...OPENROUTER_FALLBACK_MODELS]));
  const healthyModels = filterAvailableModels(allCandidateModels);
  const modelsToTry = healthyModels.length > 0 ? healthyModels : allCandidateModels;

  for (const modelId of modelsToTry) {
    try {
      const model = getAIModel(modelId);
      const { text } = await withTimeout(
        generateText({
          model,
          system,
          prompt,
          temperature,
        }),
        FALLBACK_MODEL_TIMEOUT_MS,
        `OpenRouter Text Model (${modelId})`
      );
      if (text && text.trim().length > 0) {
        const cleaned = text.trim();
        if (taskType && cachePayload !== undefined) {
          setCachedResult(taskType, cachePayload, cleaned, ttlSeconds).catch(() => {});
        }
        return cleaned;
      }
    } catch (orError) {
      if (isRateLimitError(orError)) {
        placeModelInCooldown(modelId, 60).catch(() => {});
      }
      console.warn(`[Fallback Engine] OpenRouter text model ${modelId} failed/timed out, trying next:`, orError);
    }
  }

  throw new Error('All AI providers (AWS Strands core & OpenRouter fallback) failed');
}

/**
 * Robust JSON extraction helper that extracts clean JSON from LLM outputs.
 */
export function extractJsonFromResponse(raw: string): string {
  const trimmed = raw.trim();

  // 1. Try markdown code block
  const jsonBlockRegex = /```(?:json)?\s*([\s\S]*?)\s*```/;
  const match = trimmed.match(jsonBlockRegex);
  if (match && match[1]) {
    return match[1].trim();
  }

  // 2. Try finding outermost { and }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.substring(firstBrace, lastBrace + 1);
  }

  return trimmed;
}
