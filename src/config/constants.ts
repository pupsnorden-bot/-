export const XP_PER_MESSAGE = 10;
export const XP_PER_DAY_STREAK = 50;
export const COINS_PER_MESSAGE = 5;
export const COINS_FOR_FREEZE = 50;
export const LEVEL_FORMULA_CONSTANT = 0.1;
export const DAILY_MESSAGE_LIMIT = 50;
export const PARENT_REPORT_COIN_COST = 10;
export const FREE_WEEKLY_QUESTION_LIMIT = 10;
export const FREE_CHAT_HISTORY_LIMIT = 20;
export const PRO_CHAT_HISTORY_LIMIT = 200;
export const PRO_XP_MULTIPLIER = 2;
export const PRO_COINS_MULTIPLIER = 2;

export interface ProPlanDefinition {
  id: 'pro_month' | 'pro_quarter' | 'pro_year';
  months: number;
  title: string;
  description: string;
  priceStars: number;
  priceRub: number;
  badge: string;
  highlight?: boolean;
  features: string[];
}

export const PRO_SUBSCRIPTION_PLANS: readonly ProPlanDefinition[] = [
  {
    id: 'pro_month',
    months: 1,
    title: 'Pro на 1 месяц',
    description: 'Комфортный вход в расширенный режим без длинного обязательства.',
    priceStars: 100,
    priceRub: 790,
    badge: 'Старт',
    features: [
      'Более глубокие разборы и длинные ответы',
      'Быстрый доступ к режимам подготовки и проверки решений',
      'Приоритетный опыт внутри Mini App',
    ],
  },
  {
    id: 'pro_quarter',
    months: 3,
    title: 'Pro на 3 месяца',
    description: 'Оптимальный тариф для устойчивого прогресса в течение четверти.',
    priceStars: 270,
    priceRub: 1990,
    badge: 'Выгодно',
    highlight: true,
    features: [
      'Все возможности месячного Pro',
      'Лучше подходит под учебный цикл и контрольные',
      'Самый сбалансированный тариф по цене и сроку',
    ],
  },
  {
    id: 'pro_year',
    months: 12,
    title: 'Pro на 12 месяцев',
    description: 'Максимум пользы, если хочется закрепить привычку учиться с поддержкой.',
    priceStars: 960,
    priceRub: 6990,
    badge: 'Максимум',
    features: [
      'Все Pro-возможности на долгий срок',
      'Лучшее соотношение стоимости к месяцу',
      'Подходит для долгой подготовки и семейного сценария',
    ],
  },
] as const;

export const FREE_PLAN_FEATURES = [
  'Базовый чат с ИИ-репетитором',
  'XP, коины и прогресс в профиле',
  'Стандартная родительская сводка',
] as const;

export const PRO_PLAN_FEATURES = [
  'Безлимитное количество вопросов вместо 10 в неделю',
  'Полная история диалогов и расширенный учебный контекст',
  'Более глубокие разборы, длинные ответы и ускоренный прогресс',
  'Улучшенные рекомендации для родителя и длинные отчёты',
] as const;

export const ADMIN_IDS = (process.env.ADMIN_IDS ?? '')
  .split(',')
  .map((id) => Number.parseInt(id.trim(), 10))
  .filter((id) => Number.isInteger(id));

export const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? '';
export const WEBHOOK_DOMAIN = process.env.WEBHOOK_DOMAIN ?? '';
export const MINI_APP_URL = process.env.MINI_APP_URL ?? '';

export const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash';
export const GEMINI_MAX_RETRIES = 2;
export const CONTEXT_WINDOW_SIZE = 6;
export const AI_CONTEXT_MAX_CHARS = 1800;
export const AI_RESPONSE_CACHE_TTL_MS = 1000 * 60 * 10;
export const AI_COMPLETION_CACHE_TTL_MS = 1000 * 60 * 20;

export const CHAT_CATEGORIES = ['math', 'physics', 'psychology', 'general'] as const;

export const ERROR_AI_PARSE =
  'Не смог разобрать ответ от ИИ. Попробуй чуть переформулировать вопрос, и я отвечу точнее.';
export const ERROR_AI_AUTH =
  'Сервис ИИ сейчас недоступен из-за проблемы с API-ключом. Я продолжу отвечать в локальном режиме.';
export const ERROR_AI_QUOTA =
  'Лимит запросов к ИИ временно исчерпан, поэтому я переключился в более экономный режим.';
export const ERROR_AI_TIMEOUT =
  'ИИ слишком долго собирает ответ. Попробуй сузить вопрос или повторить чуть позже.';
export const ERROR_AI_REGION =
  'Сервис ИИ недоступен в текущем регионе. Я отвечаю локально, чтобы диалог не обрывался.';
export const SUCCESS_PRO_UPGRADE =
  'Pro активирован. Теперь у тебя открыт расширенный режим с более сильной поддержкой.';
