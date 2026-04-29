import type { User } from '../types/database.js';
export interface PurchaseResult {
    success: boolean;
    reason?: 'user_not_found' | 'insufficient_coins' | 'unknown_item' | 'error';
    remainingCoins?: number;
}
export declare const calculateLevel: (xp: number) => number;
export declare const awardXP: (userId: string, amount?: number) => Promise<User | null>;
export declare const awardCoins: (userId: string, amount?: number) => Promise<boolean>;
export declare const purchaseItem: (userId: string, itemId: string, cost: number) => Promise<PurchaseResult>;
