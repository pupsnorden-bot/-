import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { COINS_FOR_FREEZE, MINI_APP_URL, PRO_SUBSCRIPTION_PLANS } from '../config/constants.js';
import { logger } from '../libs/logger.js';
import { generateReportOnDemand, initAnalyticsCron } from '../services/analytics.service.js';
import { processStudentMessage } from '../services/chat.service.js';
import { purchaseItem } from '../services/economy.service.js';
import { createAlternativeCheckout, createProInvoiceLink, handleAdminDecision, handlePhotoUpload, handlePreCheckoutQuery, handleSuccessfulPayment, syncCheckoutStatus, } from '../services/payment.service.js';
import { ensureUserExists, getUserById, linkChildToParent, } from '../services/user.service.js';
const toSyncUser = (user) => ({
    telegramId: user.id,
    username: user.username,
    firstName: user.first_name,
    lastName: user.last_name,
});
const getMiniAppUrl = () => {
    const url = MINI_APP_URL.trim();
    if (!url || url.includes('your-domain.example')) {
        return null;
    }
    try {
        const parsedUrl = new URL(url);
        return parsedUrl.protocol === 'https:' ? parsedUrl.toString() : null;
    }
    catch {
        return null;
    }
};
const buildMainKeyboard = () => {
    const miniAppUrl = getMiniAppUrl();
    return {
        keyboard: [
            ...(miniAppUrl
                ? [[{ text: '🚀 Открыть Mini App', web_app: { url: miniAppUrl } }]]
                : []),
            [{ text: '📊 Мой прогресс' }],
            [{ text: '🛍 Магазин' }],
            [{ text: '👨‍👩‍👧 Связать с родителем' }],
        ],
        resize_keyboard: true,
    };
};
const sendMiniAppEntry = async (ctx) => {
    const miniAppUrl = getMiniAppUrl();
    if (!miniAppUrl) {
        await ctx.reply('Mini App ещё не настроен для Telegram. Нужен публичный HTTPS-адрес в переменной MINI_APP_URL.');
        return;
    }
    await ctx.reply('Открывай веб-приложение по кнопке ниже:', {
        reply_markup: {
            inline_keyboard: [[{ text: '🚀 Открыть Mini App', web_app: { url: miniAppUrl } }]],
        },
    });
};
const showWelcomeMessage = async (ctx) => {
    const userName = ctx.from.first_name ?? ctx.from.username ?? 'друг';
    await ctx.reply([
        `Привет, ${userName}!`,
        '',
        'Я Nexus-Бро — твой ИИ-репетитор и напарник по учёбе.',
        'Помогаю разбирать темы простым языком, не теряться в задачах и держать темп.',
        '',
        'Что умею:',
        '• объяснять сложное без занудства',
        '• помогать с задачами и домашкой',
        '• начислять XP и коины за активность',
        '• собирать отчёты для родителей',
        '',
        'Просто отправь вопрос, и начнём.',
    ].join('\n'), {
        reply_markup: buildMainKeyboard(),
    });
};
const showLinkInstructions = async (ctx) => {
    await ctx.reply([
        'Код для привязки родителя:',
        String(ctx.from.id),
        '',
        'Отправь этот код родителю. Родитель может написать команду:',
        `/link ${ctx.from.id}`,
        '',
        'После этого я свяжу аккаунты, и родители смогут получать отчёты.',
        'Если хочешь открыть Mini App вручную, используй /app.',
    ].join('\n'));
};
const showShop = async (ctx) => {
    const userId = ctx.from.id.toString();
    const user = await getUserById(userId);
    if (!user) {
        await ctx.reply('Сначала отправь /start, чтобы я создал профиль.');
        return;
    }
    await ctx.reply([
        'Магазин Nexus-Бро',
        '',
        `Сейчас у тебя ${user.coins} коинов.`,
        '',
        'Доступные покупки:',
    ].join('\n'), {
        reply_markup: {
            inline_keyboard: [
                [
                    {
                        text: `❄️ Заморозка стрика (${COINS_FOR_FREEZE} коинов)`,
                        callback_data: 'buy_freeze',
                    },
                ],
                [{ text: '👑 Pro подписка: Stars / карта / СБП / крипта', callback_data: 'buy_pro' }],
            ],
        },
    });
};
const showProPlans = async (ctx) => {
    await ctx.reply('Выбери удобный тариф Pro:', {
        reply_markup: {
            inline_keyboard: PRO_SUBSCRIPTION_PLANS.map((plan) => [
                {
                    text: `${plan.title} · ${plan.priceStars} Stars / ${plan.priceRub} ₽`,
                    callback_data: `select_pro_plan:${plan.id}`,
                },
            ]),
        },
    });
};
const showPlanPaymentMethods = async (ctx, planId) => {
    const plan = PRO_SUBSCRIPTION_PLANS.find((item) => item.id === planId);
    if (!plan) {
        await ctx.reply('Не удалось найти тариф. Попробуй открыть список ещё раз через /pro.');
        return;
    }
    const rows = [
        [{ text: `Stars · ${plan.priceStars}`, callback_data: `pay_pro:${plan.id}:telegram_stars` }],
    ];
    if (process.env.YOOKASSA_SHOP_ID?.trim() && process.env.YOOKASSA_SECRET_KEY?.trim()) {
        rows.push([
            { text: `Картой · ${plan.priceRub} ₽`, callback_data: `pay_pro:${plan.id}:bank_card` },
            { text: `СБП · ${plan.priceRub} ₽`, callback_data: `pay_pro:${plan.id}:sbp` },
        ]);
    }
    if (process.env.CRYPTO_PAY_TOKEN?.trim()) {
        rows.push([{ text: `Криптой · ${plan.priceRub} ₽`, callback_data: `pay_pro:${plan.id}:crypto` }]);
    }
    await ctx.reply(`Выбран тариф: ${plan.title}. Теперь выбери способ оплаты:`, {
        reply_markup: {
            inline_keyboard: rows,
        },
    });
};
const showProgress = async (ctx) => {
    const userId = ctx.from.id.toString();
    const user = await getUserById(userId);
    if (!user) {
        await ctx.reply('Профиль пока не найден. Напиши /start, и я всё подготовлю.');
        return;
    }
    await ctx.reply([
        'Твой прогресс',
        '',
        `XP: ${user.xp}`,
        `Уровень: ${user.level}`,
        `Коины: ${user.coins}`,
        `Стрик: ${user.streak}`,
        `Заморозок стрика: ${user.freezeStreaks}`,
        `Pro: ${user.isPro ? 'активен' : 'не активен'}`,
    ].join('\n'));
};
const linkChildCommand = async (ctx) => {
    const text = ctx.message.text.trim();
    const [, childCodeRaw] = text.split(/\s+/, 2);
    const childCode = childCodeRaw?.trim();
    if (!childCode) {
        await ensureUserExists(toSyncUser(ctx.from));
        await showLinkInstructions(ctx);
        return;
    }
    const result = await linkChildToParent(toSyncUser(ctx.from), childCode);
    if (!result.child) {
        await ctx.reply('Я не нашёл ребёнка с таким кодом. Проверь цифры и попробуй ещё раз.');
        return;
    }
    if (result.alreadyLinked) {
        await ctx.reply('Этот ребёнок уже привязан к твоему профилю. Всё в порядке.');
        return;
    }
    const childName = result.child.firstName ?? result.child.username ?? result.child.id;
    await ctx.reply(`Готово: я привязал ребёнка ${childName} к родительскому профилю.`);
};
export const initBot = (options = {}) => {
    const { enableAnalyticsCron = false } = options;
    if (!process.env.BOT_TOKEN) {
        throw new Error('BOT_TOKEN is not defined in environment variables');
    }
    const bot = new Telegraf(process.env.BOT_TOKEN);
    bot.command('start', async (ctx) => {
        await ensureUserExists(toSyncUser(ctx.from));
        await showWelcomeMessage(ctx);
    });
    bot.command('app', async (ctx) => {
        await ensureUserExists(toSyncUser(ctx.from));
        await sendMiniAppEntry(ctx);
    });
    bot.command('link', async (ctx) => {
        await linkChildCommand(ctx);
    });
    bot.command('shop', async (ctx) => {
        await ensureUserExists(toSyncUser(ctx.from));
        await showShop(ctx);
    });
    bot.command('pro', async (ctx) => {
        await ensureUserExists(toSyncUser(ctx.from));
        await showProPlans(ctx);
    });
    bot.command('report', async (ctx) => {
        await ensureUserExists(toSyncUser(ctx.from));
        await ctx.reply('Собираю отчёт и отправлю его в этот чат, если найду данные для анализа.');
        const success = await generateReportOnDemand(ctx.from.id.toString(), bot);
        if (!success) {
            await ctx.reply('Не получилось сформировать отчёт. Проверь, что родительский профиль существует.');
        }
    });
    bot.on('pre_checkout_query', handlePreCheckoutQuery);
    bot.on(message('successful_payment'), async (ctx) => {
        await handleSuccessfulPayment(ctx);
    });
    bot.on(message('photo'), async (ctx) => {
        const caption = ctx.message.caption?.trim().toLowerCase();
        if (!caption || (!caption.startsWith('payment:') && !caption.startsWith('оплата'))) {
            return;
        }
        await handlePhotoUpload(ctx, bot);
    });
    bot.action(/^accept_payment:/, async (ctx) => {
        await handleAdminDecision(ctx, 'accept');
    });
    bot.action(/^reject_payment:/, async (ctx) => {
        await handleAdminDecision(ctx, 'reject');
    });
    bot.action('buy_freeze', async (ctx) => {
        await ctx.answerCbQuery();
        await ensureUserExists(toSyncUser(ctx.from));
        const result = await purchaseItem(ctx.from.id.toString(), 'freeze_streak', COINS_FOR_FREEZE);
        if (result.success) {
            await ctx.reply(`Заморозка стрика куплена. Остаток: ${result.remainingCoins ?? 0} коинов.`);
            return;
        }
        if (result.reason === 'insufficient_coins') {
            await ctx.reply(`Пока не хватает коинов для покупки. Сейчас у тебя ${result.remainingCoins ?? 0}.`);
            return;
        }
        await ctx.reply('Не удалось оформить покупку. Попробуй ещё раз чуть позже.');
    });
    bot.action('buy_pro', async (ctx) => {
        await ctx.answerCbQuery();
        await showProPlans(ctx);
    });
    bot.action(/^select_pro_plan:/, async (ctx) => {
        await ctx.answerCbQuery();
        const callbackData = 'data' in ctx.callbackQuery && typeof ctx.callbackQuery.data === 'string'
            ? ctx.callbackQuery.data
            : '';
        const planId = callbackData.split(':')[1];
        await showPlanPaymentMethods(ctx, planId);
    });
    bot.action(/^pay_pro:/, async (ctx) => {
        await ctx.answerCbQuery();
        const callbackData = 'data' in ctx.callbackQuery && typeof ctx.callbackQuery.data === 'string'
            ? ctx.callbackQuery.data
            : '';
        const [, planId, method] = callbackData.split(':');
        try {
            if (method === 'telegram_stars') {
                const invoice = await createProInvoiceLink(bot, ctx.from.id.toString(), planId);
                await ctx.reply(`Открываю оплату Stars: ${invoice.plan.title}. Если Telegram не покажет встроенный платёжный экран, используй ссылку ниже.`);
                await ctx.reply(invoice.url);
                return;
            }
            if (method === 'crypto' || method === 'bank_card' || method === 'sbp') {
                const checkout = await createAlternativeCheckout(ctx.from.id.toString(), planId, method);
                await ctx.reply(`Готово. Вот ссылка на оплату (${method === 'crypto' ? 'крипта' : method === 'sbp' ? 'СБП' : 'карта'}): ${checkout.url}`, {
                    reply_markup: {
                        inline_keyboard: [
                            [{ text: 'Проверить оплату', callback_data: `check_payment:${checkout.paymentId}` }],
                        ],
                    },
                });
                return;
            }
            await ctx.reply('Не удалось распознать способ оплаты. Попробуй выбрать тариф ещё раз.');
        }
        catch (error) {
            logger.error({ err: error, planId, method, userId: ctx.from.id }, 'Error creating Pro checkout');
            await ctx.reply('Не удалось подготовить оплату подписки. Попробуй ещё раз чуть позже.');
        }
    });
    bot.action(/^check_payment:/, async (ctx) => {
        await ctx.answerCbQuery();
        const callbackData = 'data' in ctx.callbackQuery && typeof ctx.callbackQuery.data === 'string'
            ? ctx.callbackQuery.data
            : '';
        const paymentId = callbackData.split(':')[1];
        try {
            const result = await syncCheckoutStatus(paymentId);
            if (result.activated) {
                await ctx.reply('Платёж подтверждён, Pro уже активирован.');
                return;
            }
            if (result.status === 'failed') {
                await ctx.reply('Платёж пока не подтверждён или был отменён.');
                return;
            }
            await ctx.reply('Платёж ещё в обработке. Попробуй проверить чуть позже.');
        }
        catch (error) {
            logger.error({ err: error, paymentId, userId: ctx.from.id }, 'Error checking payment status');
            await ctx.reply('Не удалось проверить платёж. Попробуй ещё раз позже.');
        }
    });
    bot.on(message('text'), async (ctx) => {
        const userText = ctx.message.text.trim();
        if (!userText || userText.startsWith('/')) {
            return;
        }
        if (userText === '🚀 Открыть Mini App') {
            await ensureUserExists(toSyncUser(ctx.from));
            await sendMiniAppEntry(ctx);
            return;
        }
        if (userText === '🛍 Магазин') {
            await ensureUserExists(toSyncUser(ctx.from));
            await showShop(ctx);
            return;
        }
        if (userText === '📊 Мой прогресс') {
            await ensureUserExists(toSyncUser(ctx.from));
            await showProgress(ctx);
            return;
        }
        if (userText === '👨‍👩‍👧 Связать с родителем') {
            await ensureUserExists(toSyncUser(ctx.from));
            await showLinkInstructions(ctx);
            return;
        }
        try {
            const aiResponse = await processStudentMessage({
                userId: ctx.from.id.toString(),
                message: userText,
                user: toSyncUser(ctx.from),
            });
            await ctx.reply(aiResponse.text);
        }
        catch (error) {
            if (error instanceof Error && error.message === 'FREE_LIMIT_REACHED') {
                await ctx.reply('На Free-тарифе доступно 10 вопросов в неделю. Оформи Pro через /pro или кнопку магазина, чтобы снять лимит и открыть полную историю чатов.');
                return;
            }
            logger.error({ err: error, userId: ctx.from.id }, 'Error handling user message');
            await ctx.reply('Не получилось обработать сообщение. Попробуй ещё раз.');
        }
    });
    bot.catch((error, ctx) => {
        logger.error({
            err: error,
            userId: ctx.from?.id,
            updateType: ctx.updateType,
        }, 'Bot error');
    });
    if (enableAnalyticsCron) {
        initAnalyticsCron(bot);
    }
    logger.info({ enableAnalyticsCron }, 'Bot initialized successfully');
    return bot;
};
//# sourceMappingURL=index.js.map