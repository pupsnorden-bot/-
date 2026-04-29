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
export declare const initAnalyticsCron: (bot: any) => void;
export declare const generateWeeklyReports: (bot: any) => Promise<void>;
export declare const generateReportOnDemand: (parentId: string, bot: any) => Promise<boolean>;
export declare const getParentDashboardSummary: (parentId: string) => Promise<ParentDashboardSummary>;
