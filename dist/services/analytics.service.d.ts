import type { Telegraf } from 'telegraf';
export interface ParentDashboardSummary {
    moodData: Array<{
        date: string;
        mood: number;
    }>;
    avgSentiment: number;
    activeDays: number;
    coins: number;
    isPro: boolean;
    totalMessages: number;
    linkedChildren: number;
    mostActiveCategory: string;
}
export declare const generateWeeklyReports: (bot: Telegraf) => Promise<void>;
export declare const initAnalyticsCron: (bot: Telegraf) => void;
export declare const generateReportOnDemand: (parentExternalId: string, bot: Telegraf) => Promise<boolean>;
export declare const getParentDashboardSummary: (parentExternalId: string) => Promise<ParentDashboardSummary>;
