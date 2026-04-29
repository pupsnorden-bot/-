import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WEBHOOK_DOMAIN } from './config/constants.js';
import { initBot } from './bot/index.js';
import { logger } from './libs/logger.js';
import { initDb } from './libs/db.js';
import { getParentDashboardSummary, generateReportOnDemand } from './services/analytics.service.js';
import { getAIResponse } from './services/ai.service.js';
import { getChatHistory, processStudentMessage } from './services/chat.service.js';
import { createAlternativeCheckout, createProInvoiceLink, getSubscriptionPlans, getSubscriptionStatus, syncCheckoutStatus, } from './services/payment.service.js';
import { ensureUserExists, getUserById, } from './services/user.service.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const compiledFrontendPath = join(__dirname, '../dist/frontend');
const appContexts = new Map();
const configuredWebhookUrls = new Set();
const isDevMode = () => process.env.NODE_ENV !== 'production';
const isDatabaseUnavailableError = (error) => {
    if (!error || typeof error !== 'object') {
        return false;
    }
    const maybeError = error;
    return (maybeError.code === 'P1001' ||
        Boolean(maybeError.message?.includes("Can't reach database server")));
};
const createDevProfile = (input) => ({
    id: `dev-${Number(input.telegramId)}`,
    telegramId: Number(input.telegramId),
    username: input.username,
    firstName: input.firstName,
    lastName: input.lastName,
    role: input.role ?? 'student',
    parentId: input.parentId,
    xp: 0,
    level: 1,
    coins: 0,
    streak: 0,
    freezeStreaks: 0,
    isPro: false,
});
const getWebhookSecret = () => {
    const webhookSecret = process.env.WEBHOOK_SECRET?.trim();
    if (!webhookSecret ||
        webhookSecret === 'your_webhook_secret_here' ||
        webhookSecret === 'change_me_for_production') {
        return null;
    }
    return webhookSecret;
};
const getWebhookPath = () => {
    const webhookSecret = getWebhookSecret();
    return webhookSecret ? `/webhook/telegram/${webhookSecret}` : '';
};
const getDesiredWebhookUrl = (webhookPath) => {
    if (!getWebhookSecret() || !webhookPath) {
        return null;
    }
    if (!WEBHOOK_DOMAIN) {
        logger.warn('WEBHOOK_DOMAIN is not configured. Telegram webhook cannot be synchronized automatically.');
        return null;
    }
    try {
        return new URL(webhookPath, WEBHOOK_DOMAIN).toString();
    }
    catch (error) {
        logger.error({ err: error, webhookDomain: WEBHOOK_DOMAIN }, 'Invalid WEBHOOK_DOMAIN value');
        return null;
    }
};
export const ensureTelegramWebhookConfigured = async (bot, webhookPath) => {
    if (process.env.NODE_ENV !== 'production') {
        return;
    }
    const desiredWebhookUrl = getDesiredWebhookUrl(webhookPath);
    if (!desiredWebhookUrl || configuredWebhookUrls.has(desiredWebhookUrl)) {
        return;
    }
    try {
        const webhookInfo = await bot.telegram.getWebhookInfo();
        if (webhookInfo.url !== desiredWebhookUrl) {
            await bot.telegram.setWebhook(desiredWebhookUrl);
            logger.info({ webhookUrl: desiredWebhookUrl }, 'Telegram webhook configured');
        }
        else {
            logger.info({ webhookUrl: desiredWebhookUrl }, 'Telegram webhook already configured');
        }
        configuredWebhookUrls.add(desiredWebhookUrl);
    }
    catch (error) {
        logger.error({ err: error, webhookUrl: desiredWebhookUrl }, 'Failed to configure Telegram webhook');
    }
};
export const getAppContext = (target = 'server') => {
    const existingContext = appContexts.get(target);
    if (existingContext) {
        return existingContext;
    }
    initDb();
    const bot = initBot({
        enableAnalyticsCron: target === 'server',
    });
    const app = express();
    const webhookPath = getWebhookPath();
    const hasCompiledFrontend = existsSync(compiledFrontendPath);
    app.use(express.json({ limit: '1mb' }));
    app.get('/health', (_req, res) => {
        res.status(200).json({ status: 'ok' });
    });
    app.post('/api/users/sync', async (req, res, next) => {
        const input = {
            telegramId: Number(req.body.telegramId),
            username: typeof req.body.username === 'string' ? req.body.username : undefined,
            firstName: typeof req.body.firstName === 'string' ? req.body.firstName : undefined,
            lastName: typeof req.body.lastName === 'string' ? req.body.lastName : undefined,
            role: req.body.role === 'parent' ? 'parent' : undefined,
            parentId: typeof req.body.parentId === 'string' ? req.body.parentId : undefined,
        };
        try {
            if (!Number.isFinite(Number(input.telegramId))) {
                res.status(400).json({ message: 'telegramId is required' });
                return;
            }
            const user = await ensureUserExists(input);
            res.status(200).json({ user });
        }
        catch (error) {
            if (isDevMode() && isDatabaseUnavailableError(error)) {
                logger.warn({ err: error }, 'Database unavailable, returning dev profile preview');
                res.status(200).json({ user: createDevProfile(input) });
                return;
            }
            next(error);
        }
    });
    app.post('/api/chat', async (req, res, next) => {
        const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
        const userId = String(req.body.userId ?? '');
        try {
            if (!userId || !message) {
                res.status(400).json({ message: 'userId and message are required' });
                return;
            }
            let user;
            if (req.body.user && typeof req.body.user === 'object') {
                user = {
                    telegramId: Number(req.body.user.telegramId ?? userId),
                    username: typeof req.body.user.username === 'string' ? req.body.user.username : undefined,
                    firstName: typeof req.body.user.firstName === 'string' ? req.body.user.firstName : undefined,
                    lastName: typeof req.body.user.lastName === 'string' ? req.body.user.lastName : undefined,
                };
            }
            const aiResponse = await processStudentMessage({
                userId,
                message,
                user,
            });
            res.status(200).json({
                reply: aiResponse.text,
                category: aiResponse.category,
                sentiment: aiResponse.sentiment,
                user: aiResponse.user,
                limits: aiResponse.limits,
            });
        }
        catch (error) {
            if (error instanceof Error && error.message === 'FREE_LIMIT_REACHED') {
                res.status(402).json({
                    message: 'На Free-тарифе доступно 10 вопросов в неделю. Оформи Pro, чтобы снять лимит.',
                    code: 'FREE_LIMIT_REACHED',
                });
                return;
            }
            if (isDevMode() && isDatabaseUnavailableError(error)) {
                logger.warn({ err: error, userId }, 'Database unavailable, using chat preview mode');
                const aiResponse = await getAIResponse(message, userId);
                res.status(200).json({
                    reply: aiResponse.text,
                    category: aiResponse.category,
                    sentiment: aiResponse.sentiment,
                });
                return;
            }
            next(error);
        }
    });
    app.get('/api/chat/history/:userId', async (req, res, next) => {
        try {
            const history = await getChatHistory(req.params.userId);
            res.status(200).json(history);
        }
        catch (error) {
            if (error instanceof Error && error.message === 'Unable to resolve user profile') {
                res.status(404).json({ message: 'User not found' });
                return;
            }
            next(error);
        }
    });
    app.get('/api/billing/plans', async (_req, res, next) => {
        try {
            res.status(200).json({ plans: getSubscriptionPlans() });
        }
        catch (error) {
            next(error);
        }
    });
    app.get('/api/billing/subscription/:userId', async (req, res, next) => {
        try {
            const status = await getSubscriptionStatus(req.params.userId);
            res.status(200).json(status);
        }
        catch (error) {
            if (error instanceof Error && error.message === 'User not found') {
                res.status(404).json({ message: 'User not found' });
                return;
            }
            next(error);
        }
    });
    app.post('/api/billing/invoice', async (req, res, next) => {
        const userId = typeof req.body.userId === 'string' ? req.body.userId.trim() : '';
        const planId = typeof req.body.planId === 'string' ? req.body.planId.trim() : '';
        try {
            if (!userId || !planId) {
                res.status(400).json({ message: 'userId and planId are required' });
                return;
            }
            const invoice = await createProInvoiceLink(bot, userId, planId);
            res.status(200).json(invoice);
        }
        catch (error) {
            if (error instanceof Error && error.message === 'Unknown subscription plan') {
                res.status(400).json({ message: 'Unknown subscription plan' });
                return;
            }
            next(error);
        }
    });
    app.post('/api/billing/checkout', async (req, res, next) => {
        const userId = typeof req.body.userId === 'string' ? req.body.userId.trim() : '';
        const planId = typeof req.body.planId === 'string' ? req.body.planId.trim() : '';
        const method = req.body.method === 'crypto' || req.body.method === 'bank_card' || req.body.method === 'sbp'
            ? req.body.method
            : null;
        try {
            if (!userId || !planId || !method) {
                res.status(400).json({ message: 'userId, planId and method are required' });
                return;
            }
            const checkout = await createAlternativeCheckout(userId, planId, method);
            res.status(200).json(checkout);
        }
        catch (error) {
            if (error instanceof Error) {
                if (error.message === 'Unknown subscription plan') {
                    res.status(400).json({ message: 'Unknown subscription plan' });
                    return;
                }
                if (error.message === 'User not found') {
                    res.status(404).json({ message: 'User not found' });
                    return;
                }
                if (error.message === 'CRYPTO_PAY_TOKEN is not configured' ||
                    error.message === 'YOOKASSA credentials are not configured') {
                    res.status(503).json({ message: error.message });
                    return;
                }
            }
            next(error);
        }
    });
    app.get('/api/billing/payment/:paymentId/status', async (req, res, next) => {
        try {
            const status = await syncCheckoutStatus(req.params.paymentId);
            res.status(200).json(status);
        }
        catch (error) {
            if (error instanceof Error && error.message === 'Payment not found') {
                res.status(404).json({ message: 'Payment not found' });
                return;
            }
            next(error);
        }
    });
    app.patch('/api/users/:userId/role', async (req, res, next) => {
        const userId = req.params.userId;
        const role = req.body.role === 'parent' ? 'parent' : req.body.role === 'student' ? 'student' : null;
        try {
            if (!role) {
                res.status(400).json({ message: 'role must be student or parent' });
                return;
            }
            const currentUser = await getUserById(userId);
            if (!currentUser) {
                res.status(404).json({ message: 'User not found' });
                return;
            }
            const updatedUser = await ensureUserExists({
                telegramId: currentUser.telegramId,
                username: currentUser.username,
                firstName: currentUser.firstName,
                lastName: currentUser.lastName,
                parentId: currentUser.parentId,
                role,
            });
            res.status(200).json({ user: updatedUser });
        }
        catch (error) {
            next(error);
        }
    });
    app.get('/api/analytics/parent/:parentId/summary', async (req, res, next) => {
        try {
            const summary = await getParentDashboardSummary(req.params.parentId);
            res.status(200).json(summary);
        }
        catch (error) {
            if (error instanceof Error && error.message === 'Parent profile not found') {
                res.status(404).json({ message: 'Parent profile not found' });
                return;
            }
            if (isDevMode() && isDatabaseUnavailableError(error)) {
                res.status(200).json({
                    moodData: [],
                    avgSentiment: 0,
                    activeDays: 0,
                    coins: 0,
                    isPro: false,
                    totalMessages: 0,
                    linkedChildren: 0,
                    mostActiveCategory: 'Нет данных',
                });
                return;
            }
            next(error);
        }
    });
    app.post('/api/analytics/parent/:parentId/report', async (req, res, next) => {
        try {
            const success = await generateReportOnDemand(req.params.parentId, bot);
            if (!success) {
                res.status(404).json({ message: 'Parent profile not found' });
                return;
            }
            res.status(200).json({ success: true });
        }
        catch (error) {
            if (isDevMode() && isDatabaseUnavailableError(error)) {
                res.status(200).json({ success: true });
                return;
            }
            next(error);
        }
    });
    if (webhookPath) {
        app.use(webhookPath, bot.webhookCallback(webhookPath));
        logger.info({ webhookPath, target }, 'Telegram webhook route registered');
    }
    if (hasCompiledFrontend) {
        app.use(express.static(compiledFrontendPath));
        app.get(/^\/(?!api(?:\/|$)|health$|webhook(?:\/|$)).*/, (_req, res) => {
            res.sendFile(join(compiledFrontendPath, 'index.html'));
        });
    }
    else {
        logger.warn({ frontendPath: compiledFrontendPath }, 'Frontend build directory not found');
        app.get('/', (_req, res) => {
            res.status(200).json({
                status: 'ok',
                app: 'Nexus-Бро',
                message: 'Frontend build is not available yet.',
            });
        });
    }
    app.use((error, req, res, _next) => {
        logger.error({ err: error, path: req.path, method: req.method }, 'Unhandled server error');
        res.status(500).json({ message: 'Internal server error' });
    });
    const context = {
        app,
        bot,
        webhookPath,
    };
    appContexts.set(target, context);
    return context;
};
//# sourceMappingURL=app.js.map