export interface FrontendUserProfile {
  id: string;
  telegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  role: 'student' | 'parent';
  parentId?: string;
  xp: number;
  level: number;
  coins: number;
  streak: number;
  freezeStreaks: number;
  isPro: boolean;
  proExpiry?: string;
}

export interface SyncUserPayload {
  telegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  role?: 'student' | 'parent';
}

export interface ChatLimits {
  weeklyLimit: number | null;
  usedThisWeek: number;
  remainingThisWeek: number | null;
  historyLimit: number;
}

export interface ChatResponse {
  reply: string;
  category: 'math' | 'physics' | 'psychology' | 'general';
  sentiment: number;
  user?: FrontendUserProfile;
  limits?: ChatLimits;
}

export interface ChatHistoryItem {
  id: string;
  message: string;
  reply: string | null;
  category?: string;
  sentiment: number;
  createdAt: string;
}

export interface ParentSummaryResponse {
  moodData: Array<{ date: string; mood: number }>;
  avgSentiment: number;
  activeDays: number;
  coins: number;
  isPro: boolean;
  totalMessages: number;
  linkedChildren: number;
  mostActiveCategory: string;
}

export interface PaymentMethodAvailability {
  telegramStars: boolean;
  crypto: boolean;
  bankCard: boolean;
  sbp: boolean;
}

export interface SubscriptionPlan {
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

export interface SubscriptionStatusResponse {
  user: FrontendUserProfile;
  proExpiry: string | null;
  isProActive: boolean;
  plans: SubscriptionPlan[];
  limits: ChatLimits;
  paymentMethods: PaymentMethodAvailability;
  recentPayments: Array<{
    id: string;
    amount: number;
    currency: string;
    status: string;
    createdAt: string;
    payload: string | null;
    method: string | null;
    provider: string;
    paymentUrl: string | null;
  }>;
}

export interface CheckoutSessionResponse {
  paymentId: string;
  url: string;
  plan: SubscriptionPlan;
  method: 'crypto' | 'bank_card' | 'sbp';
  provider: 'cryptobot' | 'yookassa';
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

const buildUrl = (path: string): string => (API_BASE_URL ? `${API_BASE_URL}${path}` : path);

const readErrorMessage = async (response: Response): Promise<string> => {
  const body = await response
    .clone()
    .json()
    .catch(() => null as { message?: string } | null);

  if (body?.message) {
    return body.message;
  }

  const text = await response.clone().text().catch(() => '');

  if (text.includes('<!DOCTYPE html') || text.includes('<html')) {
    return 'API вернул HTML вместо JSON. Проверь адрес backend или proxy.';
  }

  return 'Request failed';
};

const apiRequest = async <T>(path: string, init?: RequestInit): Promise<T> => {
  let response: Response;

  try {
    response = await fetch(buildUrl(path), {
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      ...init,
    });
  } catch {
    throw new Error('Не удалось подключиться к серверу. Проверь backend и повтори попытку.');
  }

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const contentType = response.headers.get('content-type') ?? '';

  if (!contentType.includes('application/json')) {
    const text = await response.text().catch(() => '');

    if (text.includes('<!DOCTYPE html') || text.includes('<html')) {
      throw new Error('API вернул HTML вместо JSON. Проверь адрес backend или proxy.');
    }

    throw new Error('Сервер вернул неожиданный формат ответа.');
  }

  return (await response.json()) as T;
};

export const syncUser = async (
  payload: SyncUserPayload,
): Promise<{ user: FrontendUserProfile }> => {
  return apiRequest('/api/users/sync', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};

export const updateUserRole = async (
  userId: string,
  role: 'student' | 'parent',
): Promise<{ user: FrontendUserProfile }> => {
  return apiRequest(`/api/users/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
};

export const sendChatMessage = async (params: {
  userId: string;
  message: string;
  user?: SyncUserPayload;
}): Promise<ChatResponse> => {
  return apiRequest('/api/chat', {
    method: 'POST',
    body: JSON.stringify(params),
  });
};

export const getChatHistory = async (
  userId: string,
): Promise<{ items: ChatHistoryItem[]; limits: ChatLimits }> => {
  return apiRequest(`/api/chat/history/${userId}`);
};

export const getParentSummary = async (parentId: string): Promise<ParentSummaryResponse> => {
  return apiRequest(`/api/analytics/parent/${parentId}/summary`);
};

export const requestParentReport = async (
  parentId: string,
): Promise<{ success: boolean }> => {
  return apiRequest(`/api/analytics/parent/${parentId}/report`, {
    method: 'POST',
  });
};

export const getSubscriptionStatus = async (
  userId: string,
): Promise<SubscriptionStatusResponse> => {
  return apiRequest(`/api/billing/subscription/${userId}`);
};

export const createSubscriptionInvoice = async (params: {
  userId: string;
  planId: SubscriptionPlan['id'];
}): Promise<{ url: string; plan: SubscriptionPlan }> => {
  return apiRequest('/api/billing/invoice', {
    method: 'POST',
    body: JSON.stringify(params),
  });
};

export const createAlternativeCheckout = async (params: {
  userId: string;
  planId: SubscriptionPlan['id'];
  method: 'crypto' | 'bank_card' | 'sbp';
}): Promise<CheckoutSessionResponse> => {
  return apiRequest('/api/billing/checkout', {
    method: 'POST',
    body: JSON.stringify(params),
  });
};

export const getCheckoutStatus = async (
  paymentId: string,
): Promise<{ status: string; activated: boolean; user?: FrontendUserProfile }> => {
  return apiRequest(`/api/billing/payment/${paymentId}/status`);
};
