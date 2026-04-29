import 'dotenv/config';
import { WEBHOOK_DOMAIN } from './config/constants.js';
import { getAppContext, ensureTelegramWebhookConfigured } from './app.js';
import { logger } from './libs/logger.js';
import { closeDb } from './libs/db.js';
const { app, bot, webhookPath } = getAppContext('server');
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const server = app.listen(PORT, HOST, async () => {
    logger.info({ port: PORT, host: HOST }, 'Server started');
    if (process.env.NODE_ENV === 'production' && webhookPath) {
        if (!WEBHOOK_DOMAIN) {
            logger.warn('WEBHOOK_DOMAIN is not configured. Webhook route is registered, but Telegram webhook was not set.');
            return;
        }
        await ensureTelegramWebhookConfigured(bot, webhookPath);
        return;
    }
    try {
        await bot.launch();
        logger.info('Bot launched in polling mode');
    }
    catch (error) {
        logger.error({ err: error }, 'Failed to launch bot in polling mode');
    }
});
server.on('error', (error) => {
    logger.error({ err: error, port: PORT, host: HOST }, 'Server failed to start');
});
process.once('SIGINT', async () => { await closeDb(); bot.stop('SIGINT'); });
process.once('SIGTERM', async () => { await closeDb(); bot.stop('SIGTERM'); });
//# sourceMappingURL=server.js.map