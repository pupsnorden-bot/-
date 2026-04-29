import type { Telegraf } from 'telegraf';
import { type ProPlanDefinition } from '../config/constants.js';
import { type ChatLimits } from './chat.service.js';
import { type PublicUserProfile } from './user.service.js';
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
export declare const getSubscriptionPlans: () => readonly ProPlanDefinition[];
export declare const handlePreCheckoutQuery: (ctx: any) => Promise<void>;
export declare const activatePro: (userId: string, months: number) => Promise<boolean>;
export declare const createProInvoiceLink: (bot: Telegraf, userId: string, planId: string) => Promise<{
    url: string;
    plan: ProPlanDefinition;
}>;
export declare const createAlternativeCheckout: (userId: string, planId: string, method: Exclude<CheckoutMethod, "telegram_stars">) => Promise<CheckoutSession>;
export declare const syncCheckoutStatus: (paymentId: string) => Promise<{
    status: string;
    activated: boolean;
    user?: PublicUserProfile;
}>;
export declare const getSubscriptionStatus: (userId: string) => Promise<SubscriptionStatus>;
export declare const handleSuccessfulPayment: (ctx: any) => Promise<void>;
export declare const handlePhotoUpload: (ctx: any, bot: Telegraf) => Promise<void>;
export declare const handleAdminDecision: (ctx: any, decision: "accept" | "reject") => Promise<void>;
export declare const requestParentReport: (userId: string) => Promise<boolean>;
export {};
