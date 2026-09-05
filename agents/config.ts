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
   1. AWS Strands Agents & Amazon Bedrock Configuration
   ------------------------------------------------------------------------- */
export const AWS_BEDROCK_MODEL_ID =
  process.env.AWS_BEDROCK_MODEL_ID ||
  process.env.AWS_STRANDS_MODEL ||
  'amazon.nova-micro-v1:0';

export const AWS_BEDROCK_FALLBACK_MODELS = [
  'amazon.nova-lite-v1:0',
  'us.anthropic.claude-3-5-haiku-20241022-v1:0',
  'anthropic.claude-3-haiku-20240307-v1:0',
  'meta.llama3-8b-instruct-v1:0',
];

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
 * Executes prompt using AWS Strands Agent SDK on Amazon Bedrock.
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
   2. Unified Orchestrator with Circuit Breaker & Cooldown Manager
   ------------------------------------------------------------------------- */

const PRIMARY_ENGINE_TIMEOUT_MS = 5500;
const FALLBACK_MODEL_TIMEOUT_MS = 4500;

/**
 * Executes structured JSON generation with:
 * 1. Result Exact Cache (< 1ms on memory, < 15ms on Redis)
 * 2. Semantic Intent Cache (fuzzy match across synonymous phrasing)
 * 3. Circuit Breaker pre-filter (skips throttled / rate-limited models instantly)
 * 4. AWS Strands SDK Core Primary Engine & Bedrock fallback models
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

  // 3. AWS Strands & Amazon Bedrock Multi-Model Pool (checked against Circuit Breaker)
  if (isAwsStrandsConfigured()) {
    const allBedrockModels = Array.from(new Set([AWS_BEDROCK_MODEL_ID, ...AWS_BEDROCK_FALLBACK_MODELS]));
    const healthyModels = filterAvailableModels(allBedrockModels);
    const modelsToTry = healthyModels.length > 0 ? healthyModels : allBedrockModels;

    for (const modelId of modelsToTry) {
      try {
        const enhancedPrompt = `${prompt}\n\nIMPORTANT: Return ONLY a valid JSON object matching the requested schema. Do NOT include markdown fences, extra commentary, or trailing text.`;
        const timeoutMs = modelId === AWS_BEDROCK_MODEL_ID ? PRIMARY_ENGINE_TIMEOUT_MS : FALLBACK_MODEL_TIMEOUT_MS;

        const rawOutput = await withTimeout(
          invokeAwsStrandsAgent({
            systemPrompt: system,
            userPrompt: enhancedPrompt,
            modelId,
          }),
          timeoutMs,
          `AWS Strands Bedrock (${modelId})`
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
          placeModelInCooldown(modelId, 60).catch(() => {});
        }
        console.warn(`[AWS Bedrock Engine] Model ${modelId} failed/throttled, trying next Bedrock model:`, awsError);
      }
    }
  }

  throw new Error('AWS Strands Bedrock agent execution failed or not configured');
}

/**
 * Executes text generation with Circuit Breaker, Result Cache, and AWS Strands Bedrock models.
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

  // 2. AWS Strands & Amazon Bedrock Multi-Model Pool
  if (isAwsStrandsConfigured()) {
    const allBedrockModels = Array.from(new Set([AWS_BEDROCK_MODEL_ID, ...AWS_BEDROCK_FALLBACK_MODELS]));
    const healthyModels = filterAvailableModels(allBedrockModels);
    const modelsToTry = healthyModels.length > 0 ? healthyModels : allBedrockModels;

    for (const modelId of modelsToTry) {
      try {
        const timeoutMs = modelId === AWS_BEDROCK_MODEL_ID ? PRIMARY_ENGINE_TIMEOUT_MS : FALLBACK_MODEL_TIMEOUT_MS;
        const textOutput = await withTimeout(
          invokeAwsStrandsAgent({
            systemPrompt: system,
            userPrompt: prompt,
            modelId,
          }),
          timeoutMs,
          `AWS Strands Bedrock Text (${modelId})`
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
          placeModelInCooldown(modelId, 60).catch(() => {});
        }
        console.warn(`[AWS Bedrock Engine] Text generation on ${modelId} failed/throttled, trying next Bedrock model:`, awsError);
      }
    }
  }

  throw new Error('AWS Strands Bedrock agent execution failed or not configured');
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
