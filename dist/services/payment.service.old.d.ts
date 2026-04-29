import type { Telegraf } from 'telegraf';
export declare const handlePreCheckoutQuery: (ctx: any) => Promise<void>;
export declare const handleSuccessfulPayment: (ctx: any) => Promise<void>;
export declare const handlePhotoUpload: (ctx: any, bot: Telegraf) => Promise<void>;
export declare const handleAdminDecision: (ctx: any, decision: "accept" | "reject") => Promise<void>;
export declare const activatePro: (userId: string, months: number) => Promise<boolean>;
