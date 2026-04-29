import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  AI_COMPLETION_CACHE_TTL_MS,
  AI_CONTEXT_MAX_CHARS,
  AI_RESPONSE_CACHE_TTL_MS,
  CHAT_CATEGORIES,
  ERROR_AI_AUTH,
  CONTEXT_WINDOW_SIZE,
  ERROR_AI_PARSE,
  ERROR_AI_QUOTA,
  ERROR_AI_REGION,
  ERROR_AI_TIMEOUT,
  GEMINI_MAX_RETRIES,
  GEMINI_MODEL,
} from '../config/constants.js';
import { logger } from '../libs/logger.js';
import { AIResponseSchema, type AIResponse } from '../validators/ai-response.schema.js';

type SessionRole = 'user' | 'model';
type ChatCategory = (typeof CHAT_CATEGORIES)[number];

interface SessionMessage {
  role: SessionRole;
  content: string;
}

interface AIRequestOptions {
  isPro?: boolean;
}

const sessionContexts = new Map<string, SessionMessage[]>();
const responseCache = new Map<string, { expiresAt: number; response: AIResponse }>();
const completionCache = new Map<string, { expiresAt: number; text: string }>();

const CATEGORY_KEYWORDS: Record<ChatCategory, string[]> = {
  math: ['матем', 'алгебр', 'геометр', 'уравнен', 'дроб', 'процент', 'логарифм', 'интеграл', 'функц', 'корень'],
  physics: ['физик', 'сила', 'ускорен', 'энерг', 'импульс', 'давлен', 'электр', 'ток', 'механик', 'напряжен'],
  psychology: ['стресс', 'тревог', 'пережив', 'эмоци', 'мотивац', 'выгор', 'самооцен', 'отношен', 'устал', 'паник'],
  general: [],
};

const POSITIVE_HINTS = ['спасибо', 'понял', 'получилось', 'круто', 'супер', 'нравится'];
const NEGATIVE_HINTS = ['не понимаю', 'непонятно', 'сложно', 'тревога', 'боюсь', 'устал', 'не могу'];

const normalizeText = (text: string): string => text.toLowerCase().trim();
const buildCacheKey = (prefix: string, value: string): string => `${prefix}:${normalizeText(value)}`;
const getCached = <T>(
  cache: Map<string, { expiresAt: number } & T>,
  key: string,
): T | null => {
  const hit = cache.get(key);

  if (!hit) {
    return null;
  }

  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }

  const { expiresAt: _expiresAt, ...payload } = hit;
  return payload as T;
};

const setCached = <T extends Record<string, unknown>>(
  cache: Map<string, { expiresAt: number } & T>,
  key: string,
  ttlMs: number,
  payload: T,
): void => {
  cache.set(key, {
    ...payload,
    expiresAt: Date.now() + ttlMs,
  });
};

const getModel = () => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not defined in environment variables');
  }

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return genAI.getGenerativeModel({ model: GEMINI_MODEL });
};

const detectCategory = (message: string): ChatCategory => {
  const normalized = normalizeText(message);

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as Array<
    [ChatCategory, string[]]
  >) {
    if (keywords.some((keyword) => normalized.includes(keyword))) {
      return category;
    }
  }

  return 'general';
};

const estimateSentiment = (message: string): number => {
  const normalized = normalizeText(message);

  if (NEGATIVE_HINTS.some((hint) => normalized.includes(hint))) {
    return 0.32;
  }

  if (POSITIVE_HINTS.some((hint) => normalized.includes(hint))) {
    return 0.82;
  }

  return 0.58;
};

const isGeminiRegionError = (error: unknown): boolean =>
  error instanceof Error && error.message.includes('User location is not supported');

const isGeminiQuotaError = (error: unknown): boolean =>
  error instanceof Error && (error.message.includes('429') || error.message.includes('quota'));

const isGeminiAuthError = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message.includes('403') ||
    error.message.toLowerCase().includes('api key') ||
    error.message.toLowerCase().includes('forbidden'));

const isGeminiTimeoutError = (error: unknown): boolean =>
  error instanceof Error && (error.message.toLowerCase().includes('timeout') || error.message.includes('504'));

const extractTopicHint = (message: string): string => {
  const trimmed = message.replace(/\s+/g, ' ').trim();
  return trimmed.length > 96 ? `${trimmed.slice(0, 93)}...` : trimmed;
};

const buildMathReply = (message: string): string => {
  const hint = extractTopicHint(message);
  return [
    'Разберём спокойно и по шагам.',
    `Похоже, вопрос связан с математикой: "${hint}".`,
    'Сначала выдели, что уже известно, затем определи, что именно нужно найти.',
    'Если пришлёшь условие целиком или промежуточный шаг, я помогу довести решение до конца.',
  ].join(' ');
};

const buildPhysicsReply = (message: string): string => {
  const hint = extractTopicHint(message);
  return [
    'Давай упростим задачу и соберём физику в понятную схему.',
    `Тема выглядит так: "${hint}".`,
    'Обычно помогает связка: явление -> формула -> единицы измерения -> подстановка чисел.',
    'Если отправишь данные из условия, я помогу выбрать формулу и объясню смысл каждого шага.',
  ].join(' ');
};

const buildPsychologyReply = (message: string): string => {
  const hint = extractTopicHint(message);
  return [
    'Я рядом, давай без гонки и давления.',
    `Слышу, что тема непростая: "${hint}".`,
    'Сейчас лучше сделать маленький следующий шаг: выдохнуть, назвать главную трудность и сократить задачу до 10-15 минут.',
    'Если хочешь, можем вместе составить мягкий план или разобрать, что именно больше всего выбивает из ритма.',
  ].join(' ');
};

const buildGeneralReply = (message: string): string => {
  const hint = extractTopicHint(message);
  return [
    'Хороший вопрос, давай разложим его на понятные части.',
    `Сейчас вижу тему так: "${hint}".`,
    'Я могу помочь с объяснением, планом решения, проверкой ответа или подготовкой к разговору или уроку.',
    'Если уточнишь контекст или пришлёшь пример, я отвечу точнее и полезнее.',
  ].join(' ');
};

const buildLocalTutorReply = (
  message: string,
  category: ChatCategory,
  reason?: string,
): string => {
  const intro = reason
    ? 'Сейчас отвечу в локальном режиме, чтобы не тормозить диалог.'
    : 'Держу ход мысли и помогаю без паузы.';

  const body =
    category === 'math'
      ? buildMathReply(message)
      : category === 'physics'
        ? buildPhysicsReply(message)
        : category === 'psychology'
          ? buildPsychologyReply(message)
          : buildGeneralReply(message);

  return `${intro} ${body}`;
};

const buildLocalCompletion = (prompt: string): string => {
  const normalized = normalizeText(prompt);

  if (normalized.includes('родител') || normalized.includes('ребён')) {
    return [
      '- Отмечайте не только результат, но и маленький прогресс: спокойный разбор, попытку решить самому, вопросы по теме.',
      '- Раз в несколько дней коротко обсуждайте, что даётся легче, а где остаётся напряжение, чтобы поддержка была точной.',
      '- Если тема повторяется и вызывает стресс, лучше дробить материал на короткие сессии и завершать их понятным итогом.',
    ].join('\n');
  }

  return [
    '- Сформулируй цель в одном предложении и отдели главное от второстепенного.',
    '- Разбей задачу на 2-3 шага и проверь первый шаг сразу, без попытки решить всё целиком.',
    '- Если нужен более точный ответ, пришли исходные данные или пример, и я соберу решение аккуратнее.',
  ].join('\n');
};

const createFallbackResponse = (message: string, reason?: string): AIResponse => {
  const category = detectCategory(message);
  const sentiment = estimateSentiment(message);

  return {
    text: buildLocalTutorReply(message, category, reason),
    category,
    sentiment,
  };
};

const buildSystemPrompt = (options?: AIRequestOptions): string => {
  const proHint = options?.isPro
    ? 'Пользователь в Pro-режиме: можно отвечать подробнее, глубже и чуть структурированнее.'
    : 'Пользователь на Free-тарифе: отвечай компактно, но полезно.';

  return `Ты — Nexus-Бро, дружелюбный ИИ-репетитор и наставник.
Отвечай по-русски, спокойно, ясно и без канцелярита.
Объясняй сложные темы простым языком, без высокомерия.
Если вопрос учебный, веди ученика по шагам. Если эмоциональный — отвечай бережно и поддерживающе.
Не придумывай факты и не обещай невозможное.
${proHint}

ОТВЕЧАЙ СТРОГО В ФОРМАТЕ JSON БЕЗ MARKDOWN-ОБЕРТОК:
{"text": "твой ответ", "category": "math|physics|psychology|general", "sentiment": 0.0-1.0}`;
};

const buildCompletionPrompt = (prompt: string): string => {
  return `Ты — Nexus-Бро. Ответь по-русски простым и полезным текстом.
Без JSON, без markdown-обёрток, без вступления "конечно".

Запрос:
${prompt}`;
};

const extractJson = (rawText: string): string => {
  const trimmed = rawText.trim();

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    return trimmed;
  }

  const codeFenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeFenceMatch?.[1]) {
    return codeFenceMatch[1].trim();
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  throw new Error('Model response does not contain valid JSON');
};

const parseAIResponse = (rawText: string): AIResponse => {
  const json = extractJson(rawText);
  return AIResponseSchema.parse(JSON.parse(json));
};

const updateContext = (
  userId: string,
  userMessage: string,
  aiMessage: string,
  options?: AIRequestOptions,
): void => {
  const existing = sessionContexts.get(userId) ?? [];
  const contextWindowSize = options?.isPro ? CONTEXT_WINDOW_SIZE * 2 : CONTEXT_WINDOW_SIZE;
  const next: SessionMessage[] = [
    ...existing,
    { role: 'user' as const, content: userMessage },
    { role: 'model' as const, content: aiMessage },
  ].slice(-contextWindowSize * 2);

  sessionContexts.set(userId, next);
};

const getContextText = (userId: string): string => {
  const history = sessionContexts.get(userId) ?? [];

  if (!history.length) {
    return 'История диалога пока пустая.';
  }

  const contextText = history
    .map((entry) => `${entry.role === 'user' ? 'Ученик' : 'Nexus-Бро'}: ${entry.content}`)
    .join('\n');

  return contextText.length > AI_CONTEXT_MAX_CHARS
    ? contextText.slice(-AI_CONTEXT_MAX_CHARS)
    : contextText;
};

const generateGeminiText = async (prompt: string): Promise<string> => {
  const model = getModel();
  const result = await model.generateContent(prompt);
  return result.response.text();
};

const withRetries = async <T>(task: () => Promise<T>): Promise<T> => {
  let lastError: unknown;

  for (let attempt = 0; attempt <= GEMINI_MAX_RETRIES; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;

      if (attempt === GEMINI_MAX_RETRIES || isGeminiRegionError(error)) {
        break;
      }
    }
  }

  throw lastError;
};

export const getAIResponse = async (
  message: string,
  userId: string,
  options?: AIRequestOptions,
): Promise<AIResponse> => {
  const cacheKey = buildCacheKey(userId, message);
  const cached = getCached(responseCache, cacheKey);

  if (cached?.response) {
    logger.debug?.({ userId }, 'Returning cached AI response');
    updateContext(userId, message, cached.response.text, options);
    return cached.response;
  }

  const prompt = [
    buildSystemPrompt(options),
    '',
    'Контекст диалога:',
    getContextText(userId),
    '',
    `Новый вопрос ученика: ${message}`,
  ].join('\n');

  try {
    const rawText = await withRetries(() => generateGeminiText(prompt));
    const parsed = parseAIResponse(rawText);
    updateContext(userId, message, parsed.text, options);
    setCached(responseCache, cacheKey, AI_RESPONSE_CACHE_TTL_MS, { response: parsed });
    return parsed;
  } catch (error) {
    logger.warn({ err: error, userId }, 'Gemini response failed, falling back to local tutor mode');

    if (isGeminiRegionError(error)) {
      const fallback = createFallbackResponse(message, ERROR_AI_REGION);
      updateContext(userId, message, fallback.text, options);
      setCached(responseCache, cacheKey, AI_RESPONSE_CACHE_TTL_MS, { response: fallback });
      return fallback;
    }

    if (isGeminiQuotaError(error)) {
      const fallback = createFallbackResponse(message, ERROR_AI_QUOTA);
      updateContext(userId, message, fallback.text, options);
      setCached(responseCache, cacheKey, AI_RESPONSE_CACHE_TTL_MS, { response: fallback });
      return fallback;
    }

    if (isGeminiAuthError(error)) {
      const fallback = createFallbackResponse(message, ERROR_AI_AUTH);
      updateContext(userId, message, fallback.text, options);
      setCached(responseCache, cacheKey, AI_RESPONSE_CACHE_TTL_MS, { response: fallback });
      return fallback;
    }

    if (isGeminiTimeoutError(error)) {
      const fallback = createFallbackResponse(message, ERROR_AI_TIMEOUT);
      updateContext(userId, message, fallback.text, options);
      setCached(responseCache, cacheKey, AI_RESPONSE_CACHE_TTL_MS, { response: fallback });
      return fallback;
    }

    const fallback = createFallbackResponse(message, ERROR_AI_PARSE);
    updateContext(userId, message, fallback.text, options);
    setCached(responseCache, cacheKey, AI_RESPONSE_CACHE_TTL_MS, { response: fallback });
    return fallback;
  }
};

export const getAICompletion = async (prompt: string): Promise<string> => {
  const cacheKey = buildCacheKey('completion', prompt);
  const cached = getCached(completionCache, cacheKey);

  if (cached?.text) {
    return cached.text;
  }

  try {
    const text = await withRetries(() => generateGeminiText(buildCompletionPrompt(prompt)));
    setCached(completionCache, cacheKey, AI_COMPLETION_CACHE_TTL_MS, { text });
    return text;
  } catch (error) {
    logger.warn({ err: error }, 'Gemini completion failed, using local completion fallback');
    const text = buildLocalCompletion(prompt);
    setCached(completionCache, cacheKey, AI_COMPLETION_CACHE_TTL_MS, { text });
    return text;
  }
};
