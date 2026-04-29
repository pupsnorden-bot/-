export interface PurchaseResult {
    success: boolean;
    reason?: 'user_not_found' | 'insufficient_coins' | 'unknown_item' | 'error';
    remainingCoins?: number;
}
export declare const addXP: (userId: string, amount?: number) => Promise<{
    newXp: number;
    newLevel: number;
}>;
export declare const addCoins: (userId: string, amount?: number) => Promise<{
    newCoins: number;
}>;
export declare const awardXP: (userId: string, amount?: number) => Promise<{
    newXp: number;
    newLevel: number;
}>;
export declare const awardCoins: (userId: string, amount?: number) => Promise<{
    newCoins: number;
}>;
export declare const purchaseItem: (userId: string, itemId: string, price?: number) => Promise<PurchaseResult>;
