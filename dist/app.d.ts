import { type Express } from 'express';
import { Telegraf } from 'telegraf';
type AppTarget = 'server';
interface AppContext {
    app: Express;
    bot: Telegraf;
    webhookPath: string;
}
export declare const ensureTelegramWebhookConfigured: (bot: Telegraf, webhookPath: string) => Promise<void>;
export declare const getAppContext: (target?: AppTarget) => AppContext;
export {};
