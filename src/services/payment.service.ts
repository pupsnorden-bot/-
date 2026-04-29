import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import type { Telegraf } from 'telegraf';
import {
  ADMIN_IDS,
  PRO_SUBSCRIPTION_PLANS,
  SUCCESS_PRO_UPGRADE,
  type ProPlanDefinition,
} from '../config/constants.js';
import { getDb } from '../libs/db.js';
import { logger } from '../libs/logger.js';
import { getChatLimits, type ChatLimits } from './chat.service.js';
import {
  findUserRecordByExternalId,
  findUserRecordByTelegramId,
  toPublicUserProfile,
  type PublicUserProfile,
} from './user.service.js';

type CheckoutMethod = 'telegram_stars' | 'crypto' | 'bank_card' | 'sbp';
type PaymentProvider = 'telegram_stars' | 'cryptobot' | 'yookassa' | 'manual';

interface RecentPaymentItem {
  id: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  payload: string | null;
  method: string | null;
  provider: string;
  paymentUrl: string | null;
}

interface PaymentMethodAvailability {
  telegramStars: boolean;
  crypto: boolean;
  bankCard: boolean;
  sbp: boolean;
}

interface SubscriptionStatus {
  user: PublicUserProfile;
  proExpiry: string | null;
  isProActive: boolean;
  plans: readonly ProPlanDefinition[];
  limits: ChatLimits;
  paymentMethods: PaymentMethodAvailability;
  recentPayments: RecentPaymentItem[];
}

interface CheckoutSession {
  paymentId: string;
  url: string;
  plan: ProPlanDefinition;
  method: CheckoutMethod;
  provider: PaymentProvider;
}

interface CryptoBotInvoice {
  invoice_id: number;
  status: 'active' | 'paid' | 'expired';
  bot_invoice_url?: string;
  mini_app_invoice_url?: string;
  web_app_invoice_url?: string;
  amount: string;
  fiat?: string;
  payload?: string;
}

interface YooKassaPayment {
  id: string;
  status: 'pending' | 'waiting_for_capture' | 'succeeded' | 'canceled';
  confirmation?: {
    type: string;
    confirmation_url?: string;
  };
}

const getPrisma = (): PrismaClient => getDb() as PrismaClient;

export const getSubscriptionPlans = (): readonly ProPlanDefinition[] => PRO_SUBSCRIPTION_PLANS;

const getPlanById = (planId: string): ProPlanDefinition | null => {
  return PRO_SUBSCRIPTION_PLANS.find((plan) => plan.id === planId) ?? null;
};

const getPlanByPayload = (payload: string): ProPlanDefinition | null => {
  const [, planId] = payload.split(':');
  return planId ? getPlanById(planId) : null;
};

const getInvoicePayload = (plan: ProPlanDefinition, userId: string): string => {
  return `pro:${plan.id}:${userId}`;
};

const getPaymentMethodsAvailability = (): PaymentMethodAvailability => ({
  telegramStars: true,
  crypto: Boolean(process.env.CRYPTO_PAY_TOKEN?.trim()),
  bankCard: Boolean(process.env.YOOKASSA_SHOP_ID?.trim() && process.env.YOOKASSA_SECRET_KEY?.trim()),
  sbp: Boolean(process.env.YOOKASSA_SHOP_ID?.trim() && process.env.YOOKASSA_SECRET_KEY?.trim()),
});

const normalizeSubscriptionState = async (userId: string): Promise<PublicUserProfile | null> => {
  const prisma = getPrisma();
  const user = await findUserRecordByExternalId(userId);

  if (!user) {
    return null;
  }

  const isExpired = Boolean(user.isPro && user.proExpiry && user.proExpiry <= new Date());

  if (isExpired) {
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        isPro: false,
        proExpiry: null,
      },
    });

    return toPublicUserProfile(updated);
  }

  return toPublicUserProfile(user);
};

const requireProviderConfig = (method: CheckoutMethod): void => {
  if (method === 'crypto' && !process.env.CRYPTO_PAY_TOKEN?.trim()) {
    throw new Error('CRYPTO_PAY_TOKEN is not configured');
  }

  if ((method === 'bank_card' || method === 'sbp') && (!process.env.YOOKASSA_SHOP_ID?.trim() || !process.env.YOOKASSA_SECRET_KEY?.trim())) {
    throw new Error('YOOKASSA credentials are not configured');
  }
};

const createCryptoPayInvoice = async (
  plan: ProPlanDefinition,
  localPaymentId: string,
  userId: string,
): Promise<{ externalPaymentId: string; paymentUrl: string }> => {
  const apiToken = process.env.CRYPTO_PAY_TOKEN?.trim();

  if (!apiToken) {
    throw new Error('CRYPTO_PAY_TOKEN is not configured');
  }

  const response = await fetch('https://pay.crypt.bot/api/createInvoice', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Crypto-Pay-API-Token': apiToken,
    },
    body: JSON.stringify({
      currency_type: 'fiat',
      fiat: 'RUB',
      amount: plan.priceRub.toFixed(2),
      accepted_assets: 'USDT,TON,BTC,ETH,TRX',
      description: `Nexus-Бро · ${plan.title}`,
      hidden_message: 'После оплаты Pro будет активирован автоматически после проверки статуса.',
      paid_btn_name: 'openBot',
      paid_btn_url: process.env.MINI_APP_URL?.trim() || process.env.WEBHOOK_DOMAIN?.trim() || 'https://t.me',
      payload: JSON.stringify({
        localPaymentId,
        userId,
        planId: plan.id,
      }),
      expires_in: 3600,
    }),
  });

  const body = (await response.json()) as {
    ok: boolean;
    error?: string;
    result?: CryptoBotInvoice;
  };

  if (!response.ok || !body.ok || !body.result) {
    throw new Error(body.error || 'Failed to create Crypto Pay invoice');
  }

  return {
    externalPaymentId: String(body.result.invoice_id),
    paymentUrl:
      body.result.mini_app_invoice_url ||
      body.result.web_app_invoice_url ||
      body.result.bot_invoice_url ||
      '',
  };
};

const createYooKassaPayment = async (
  plan: ProPlanDefinition,
  localPaymentId: string,
  method: 'bank_card' | 'sbp',
): Promise<{ externalPaymentId: string; paymentUrl: string }> => {
  const shopId = process.env.YOOKASSA_SHOP_ID?.trim();
  const secretKey = process.env.YOOKASSA_SECRET_KEY?.trim();

  if (!shopId || !secretKey) {
    throw new Error('YOOKASSA credentials are not configured');
  }

  const returnUrl =
    process.env.YOOKASSA_RETURN_URL?.trim() ||
    process.env.MINI_APP_URL?.trim() ||
    process.env.WEBHOOK_DOMAIN?.trim() ||
    'https://t.me';

  const auth = Buffer.from(`${shopId}:${secretKey}`).toString('base64');
  const response = await fetch('https://api.yookassa.ru/v3/payments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
      'Idempotence-Key': randomUUID(),
    },
    body: JSON.stringify({
      amount: {
        value: plan.priceRub.toFixed(2),
        currency: 'RUB',
      },
      payment_method_data: {
        type: method,
      },
      confirmation: {
        type: 'redirect',
        return_url: returnUrl,
      },
      capture: true,
      description: `Nexus-Бро · ${plan.title}`,
      metadata: {
        localPaymentId,
        planId: plan.id,
      },
    }),
  });

  const body = (await response.json()) as YooKassaPayment & { type?: string; description?: string };

  if (!response.ok || !body.id || !body.confirmation?.confirmation_url) {
    throw new Error('Failed to create YooKassa payment');
  }

  return {
    externalPaymentId: body.id,
    paymentUrl: body.confirmation.confirmation_url,
  };
};

const syncCryptoBotInvoice = async (paymentId: string): Promise<{ status: string; activated: boolean }> => {
  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });

  if (!payment || !payment.externalPaymentId) {
    throw new Error('Payment not found');
  }

  const apiToken = process.env.CRYPTO_PAY_TOKEN?.trim();

  if (!apiToken) {
    throw new Error('CRYPTO_PAY_TOKEN is not configured');
  }

  const url = new URL('https://pay.crypt.bot/api/getInvoices');
  url.searchParams.set('invoice_ids', payment.externalPaymentId);

  const response = await fetch(url, {
    headers: {
      'Crypto-Pay-API-Token': apiToken,
    },
  });

  const body = (await response.json()) as {
    ok: boolean;
    error?: string;
    result?: { items?: CryptoBotInvoice[] };
  };

  if (!response.ok || !body.ok) {
    throw new Error(body.error || 'Failed to fetch Crypto Pay invoice');
  }

  const invoice = body.result?.items?.[0];

  if (!invoice) {
    throw new Error('Crypto Pay invoice not found');
  }

  if (invoice.status === 'paid' && payment.status !== 'completed') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'completed' },
    });

    const plan = payment.payload ? getPlanByPayload(payment.payload) : null;

    if (plan) {
      await activatePro(payment.userId, plan.months);
    }

    return { status: 'completed', activated: true };
  }

  if (invoice.status === 'expired' && payment.status === 'pending') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'failed' },
    });

    return { status: 'failed', activated: false };
  }

  return { status: payment.status, activated: false };
};

const syncYooKassaPayment = async (paymentId: string): Promise<{ status: string; activated: boolean }> => {
  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });

  if (!payment || !payment.externalPaymentId) {
    throw new Error('Payment not found');
  }

  const shopId = process.env.YOOKASSA_SHOP_ID?.trim();
  const secretKey = process.env.YOOKASSA_SECRET_KEY?.trim();

  if (!shopId || !secretKey) {
    throw new Error('YOOKASSA credentials are not configured');
  }

  const auth = Buffer.from(`${shopId}:${secretKey}`).toString('base64');
  const response = await fetch(`https://api.yookassa.ru/v3/payments/${payment.externalPaymentId}`, {
    headers: {
      Authorization: `Basic ${auth}`,
    },
  });

  const body = (await response.json()) as YooKassaPayment;

  if (!response.ok || !body.id) {
    throw new Error('Failed to fetch YooKassa payment');
  }

  if (body.status === 'succeeded' && payment.status !== 'completed') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'completed' },
    });

    const plan = payment.payload ? getPlanByPayload(payment.payload) : null;

    if (plan) {
      await activatePro(payment.userId, plan.months);
    }

    return { status: 'completed', activated: true };
  }

  if (body.status === 'canceled' && payment.status === 'pending') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'failed' },
    });

    return { status: 'failed', activated: false };
  }

  return { status: payment.status, activated: false };
};

export const handlePreCheckoutQuery = async (ctx: any): Promise<void> => {
  try {
    const payload = ctx.preCheckoutQuery.invoice_payload;
    const plan = payload ? getPlanByPayload(payload) : null;

    if (!plan) {
      await ctx.answerPreCheckoutQuery(false, 'Не удалось распознать тариф подписки.');
      return;
    }

    await ctx.answerPreCheckoutQuery(true);
    logger.info({ userId: ctx.from.id, payload, planId: plan.id }, 'Pre-checkout query answered');
  } catch (error) {
    logger.error({ err: error }, 'Error handling pre-checkout query');
    await ctx.answerPreCheckoutQuery(false, 'Ошибка обработки платежа.');
  }
};

export const activatePro = async (userId: string, months: number): Promise<boolean> => {
  try {
    const prisma = getPrisma();
    const user = await findUserRecordByExternalId(userId);

    if (!user) {
      logger.warn({ userId }, 'User not found for Pro activation');
      return false;
    }

    const now = new Date();
    const currentExpiry = user.proExpiry && user.proExpiry > now ? new Date(user.proExpiry) : now;
    currentExpiry.setMonth(currentExpiry.getMonth() + months);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        isPro: true,
        proExpiry: currentExpiry,
      },
    });

    logger.info({ userId: user.id, months, proExpiry: currentExpiry }, 'Pro subscription activated');
    return true;
  } catch (error) {
    logger.error({ err: error, userId, months }, 'Error activating Pro subscription');
    return false;
  }
};

export const createProInvoiceLink = async (
  bot: Telegraf,
  userId: string,
  planId: string,
): Promise<{ url: string; plan: ProPlanDefinition }> => {
  const plan = getPlanById(planId);

  if (!plan) {
    throw new Error('Unknown subscription plan');
  }

  const invoiceLink = await bot.telegram.createInvoiceLink({
    title: `Nexus-Бро · ${plan.title}`,
    description: plan.description,
    payload: getInvoicePayload(plan, userId),
    currency: 'XTR',
    prices: [
      {
        label: plan.title,
        amount: plan.priceStars,
      },
    ],
    provider_token: '',
  });

  return {
    url: invoiceLink,
    plan,
  };
};

export const createAlternativeCheckout = async (
  userId: string,
  planId: string,
  method: Exclude<CheckoutMethod, 'telegram_stars'>,
): Promise<CheckoutSession> => {
  requireProviderConfig(method);
  const prisma = getPrisma();
  const user = await findUserRecordByExternalId(userId);
  const plan = getPlanById(planId);

  if (!user) {
    throw new Error('User not found');
  }

  if (!plan) {
    throw new Error('Unknown subscription plan');
  }

  const payment = await prisma.payment.create({
    data: {
      userId: user.id,
      amount: plan.priceRub,
      currency: method === 'crypto' ? 'RUB' : 'RUB',
      status: 'pending',
      provider: method === 'crypto' ? 'cryptobot' : 'yookassa',
      method,
      payload: getInvoicePayload(plan, user.id),
      metadata: JSON.stringify({
        planId: plan.id,
      }),
    },
  });

  const external =
    method === 'crypto'
      ? await createCryptoPayInvoice(plan, payment.id, user.id)
      : await createYooKassaPayment(plan, payment.id, method);

  await prisma.payment.update({
    where: { id: payment.id },
    data: {
      externalPaymentId: external.externalPaymentId,
      paymentUrl: external.paymentUrl,
    },
  });

  return {
    paymentId: payment.id,
    url: external.paymentUrl,
    plan,
    method,
    provider: method === 'crypto' ? 'cryptobot' : 'yookassa',
  };
};

export const syncCheckoutStatus = async (
  paymentId: string,
): Promise<{ status: string; activated: boolean; user?: PublicUserProfile }> => {
  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
  });

  if (!payment) {
    throw new Error('Payment not found');
  }

  const result =
    payment.provider === 'cryptobot'
      ? await syncCryptoBotInvoice(paymentId)
      : payment.provider === 'yookassa'
        ? await syncYooKassaPayment(paymentId)
        : { status: payment.status, activated: false };

  const user = await normalizeSubscriptionState(payment.userId);

  return {
    ...result,
    user: user ?? undefined,
  };
};

export const getSubscriptionStatus = async (userId: string): Promise<SubscriptionStatus> => {
  const prisma = getPrisma();
  const user = await normalizeSubscriptionState(userId);

  if (!user) {
    throw new Error('User not found');
  }

  const recentPayments = await prisma.payment.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });

  const record = await findUserRecordByExternalId(user.id);
  const proExpiry = record?.proExpiry?.toISOString() ?? null;
  const isProActive = Boolean(record?.isPro && record.proExpiry && record.proExpiry > new Date());
  const limits = await getChatLimits(user.id);

  return {
    user: {
      ...user,
      isPro: isProActive,
      proExpiry: proExpiry ?? undefined,
    },
    proExpiry,
    isProActive,
    plans: PRO_SUBSCRIPTION_PLANS,
    limits,
    paymentMethods: getPaymentMethodsAvailability(),
    recentPayments: recentPayments.map((payment) => ({
      id: payment.id,
      amount: Number(payment.amount),
      currency: payment.currency,
      status: payment.status,
      createdAt: payment.createdAt.toISOString(),
      payload: payment.payload,
      method: payment.method,
      provider: payment.provider,
      paymentUrl: payment.paymentUrl,
    })),
  };
};

export const handleSuccessfulPayment = async (ctx: any): Promise<void> => {
  try {
    const prisma = getPrisma();
    const payload = ctx.message.successful_payment.invoice_payload;
    const telegramUserId = ctx.from.id;
    const user = await findUserRecordByTelegramId(telegramUserId);
    const plan = getPlanByPayload(payload);

    if (!user) {
      await ctx.reply('Платёж прошёл, но профиль не найден. Напиши /start и повтори попытку.');
      return;
    }

    if (!plan) {
      logger.warn({ payload, telegramUserId }, 'Invalid payload for successful payment');
      await ctx.reply(
        'Платёж прошёл, но срок подписки не удалось определить. Напиши в поддержку, и мы быстро поможем.',
      );
      return;
    }

    await prisma.payment.create({
      data: {
        userId: user.id,
        amount: Number(ctx.message.successful_payment.total_amount ?? 0),
        currency: ctx.message.successful_payment.currency ?? 'XTR',
        status: 'completed',
        provider: 'telegram_stars',
        method: 'telegram_stars',
        payload,
      },
    });

    await activatePro(user.id, plan.months);
    await ctx.reply(SUCCESS_PRO_UPGRADE);

    logger.info({ userId: user.id, payload, months: plan.months, planId: plan.id }, 'Successful payment processed');
  } catch (error) {
    logger.error({ err: error }, 'Error handling successful payment');
    await ctx.reply(
      'Платёж прошёл, но подписку не удалось обновить автоматически. Напиши в поддержку, и мы всё поправим.',
    );
  }
};

export const handlePhotoUpload = async (ctx: any, bot: Telegraf): Promise<void> => {
  try {
    const prisma = getPrisma();
    const photo = ctx.message.photo?.[ctx.message.photo.length - 1];

    if (!photo) {
      await ctx.reply('Не удалось получить фото чека. Попробуй отправить изображение ещё раз.');
      return;
    }

    const user = await findUserRecordByTelegramId(ctx.from.id);

    if (!user) {
      await ctx.reply('Сначала напиши /start, чтобы я создал профиль перед отправкой чека.');
      return;
    }

    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        amount: 0,
        currency: 'manual',
        status: 'pending',
        provider: 'manual',
        method: 'manual',
        fileId: photo.file_id,
      },
    });

    const caption = [
      `Новый чек на ручную проверку от пользователя ${user.telegramId.toString()}`,
      `Payment ID: ${payment.id}`,
    ].join('\n');

    for (const adminId of ADMIN_IDS) {
      try {
        await bot.telegram.sendPhoto(adminId, photo.file_id, {
          caption,
          reply_markup: {
            inline_keyboard: [
              [
                { text: 'Принять', callback_data: `accept_payment:${payment.id}` },
                { text: 'Отклонить', callback_data: `reject_payment:${payment.id}` },
              ],
            ],
          },
        });
      } catch (error) {
        logger.error({ err: error, adminId, paymentId: payment.id }, 'Error notifying admin');
      }
    }

    await ctx.reply(
      'Чек отправлен на проверку. Как только администратор подтвердит оплату, подписка обновится автоматически.',
    );

    logger.info({ userId: user.id, fileId: photo.file_id, paymentId: payment.id }, 'Manual payment request submitted');
  } catch (error) {
    logger.error({ err: error }, 'Error handling photo upload');
    await ctx.reply('Не удалось отправить чек на проверку. Попробуй ещё раз чуть позже.');
  }
};

export const handleAdminDecision = async (
  ctx: any,
  decision: 'accept' | 'reject',
): Promise<void> => {
  try {
    const prisma = getPrisma();
    const paymentId = ctx.callbackQuery.data.split(':')[1];
    const adminId = ctx.from.id;

    if (!ADMIN_IDS.includes(adminId)) {
      await ctx.answerCbQuery('У тебя нет прав для этого действия.');
      return;
    }

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { user: true },
    });

    if (!payment) {
      await ctx.answerCbQuery('Платёж не найден.');
      return;
    }

    if (decision === 'accept') {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'completed' },
      });

      await activatePro(payment.userId, 1);

      try {
        await ctx.telegram.sendMessage(payment.user.telegramId.toString(), SUCCESS_PRO_UPGRADE);
      } catch (error) {
        logger.warn({ err: error, userId: payment.userId }, 'Could not notify user about payment acceptance');
      }

      await ctx.answerCbQuery('Платёж подтверждён.');
      await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      logger.info({ paymentId, userId: payment.userId, adminId }, 'Manual payment accepted');
      return;
    }

    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'failed' },
    });

    try {
      await ctx.telegram.sendMessage(
        payment.user.telegramId.toString(),
        'Проверка чека не прошла. Если это ошибка, свяжись с поддержкой и приложи чек повторно.',
      );
    } catch (error) {
      logger.warn({ err: error, userId: payment.userId }, 'Could not notify user about payment rejection');
    }

    await ctx.answerCbQuery('Платёж отклонён.');
    await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
    logger.info({ paymentId, userId: payment.userId, adminId }, 'Manual payment rejected');
  } catch (error) {
    logger.error({ err: error }, 'Error handling admin decision');
    await ctx.answerCbQuery('Не удалось обработать решение по платежу.');
  }
};

export const requestParentReport = async (userId: string): Promise<boolean> => {
  const user = await findUserRecordByExternalId(userId);

  if (!user) {
    logger.warn({ userId }, 'Parent report request skipped because user was not found');
    return false;
  }

  logger.info({ userId: user.id }, 'Parent report requested');
  return true;
};
