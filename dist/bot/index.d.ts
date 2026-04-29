import { Telegraf } from 'telegraf';
interface InitBotOptions {
    enableAnalyticsCron?: boolean;
}
export declare const initBot: (options?: InitBotOptions) => Telegraf;
export {};
