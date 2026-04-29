export type ChatCategory = 'math' | 'physics' | 'psychology' | 'general';
export interface User {
    id: string;
    telegramId: number;
    username?: string;
    firstName?: string;
    lastName?: string;
    role: 'student' | 'parent';
    parentId?: string;
    xp: number;
    level: number;
    coins: number;
    streak: number;
    freezeStreaks: number;
    lastActive: Date;
    isPro: boolean;
    proExpiry?: Date;
    createdAt: Date;
    updatedAt: Date;
}
export interface ChatLog {
    id: string;
    userId: string;
    message: string;
    response: string;
    timestamp: Date;
    sentiment?: number;
    category?: ChatCategory;
}
export interface Payment {
    id: string;
    userId: string;
    amount: number;
    currency: string;
    status: 'pending' | 'completed' | 'rejected';
    type: 'stars' | 'manual';
    payload?: string;
    fileId?: string;
    createdAt: Date;
    updatedAt: Date;
}
export interface Config {
    id: string;
    key: string;
    value: string;
}
