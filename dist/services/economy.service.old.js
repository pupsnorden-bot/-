import { FieldValue } from 'firebase-admin/firestore';
import { COINS_PER_MESSAGE, LEVEL_FORMULA_CONSTANT, XP_PER_MESSAGE, } from '../config/constants.js';
import { getDb } from '../libs/firebase.js';
import { logger } from '../libs/logger.js';
export const calculateLevel = (xp) => {
    if (xp < 0) {
        return 0;
    }
    return Math.floor(LEVEL_FORMULA_CONSTANT * Math.sqrt(xp));
};
export const awardXP = async (userId, amount = XP_PER_MESSAGE) => {
    try {
        const db = getDb();
        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();
        if (!userDoc.exists) {
            logger.warn({ userId }, 'User not found when awarding XP');
            return null;
        }
        const userData = userDoc.data();
        const newXp = Number(userData.xp ?? 0) + amount;
        const newLevel = calculateLevel(newXp);
        const nextLastActive = new Date();
        await userRef.update({
            xp: newXp,
            level: newLevel,
            lastActive: nextLastActive,
            updatedAt: nextLastActive,
        });
        if (newLevel > Number(userData.level ?? 0)) {
            logger.info({ userId, oldLevel: userData.level, newLevel }, 'User leveled up');
        }
        return {
            ...userData,
            xp: newXp,
            level: newLevel,
            lastActive: nextLastActive,
            updatedAt: nextLastActive,
        };
    }
    catch (error) {
        logger.error({ err: error, userId }, 'Error awarding XP');
        return null;
    }
};
export const awardCoins = async (userId, amount = COINS_PER_MESSAGE) => {
    try {
        const db = getDb();
        const userRef = db.collection('users').doc(userId);
        await userRef.update({
            coins: FieldValue.increment(amount),
            updatedAt: new Date(),
        });
        logger.info({ userId, amount }, 'Coins awarded to user');
        return true;
    }
    catch (error) {
        logger.error({ err: error, userId }, 'Error awarding coins');
        return false;
    }
};
export const purchaseItem = async (userId, itemId, cost) => {
    try {
        const db = getDb();
        const userRef = db.collection('users').doc(userId);
        return await db.runTransaction(async (transaction) => {
            const userDoc = await transaction.get(userRef);
            if (!userDoc.exists) {
                logger.warn({ userId, itemId }, 'User not found when purchasing item');
                return { success: false, reason: 'user_not_found' };
            }
            const userData = userDoc.data();
            const currentCoins = Number(userData.coins ?? 0);
            if (currentCoins < cost) {
                logger.warn({ userId, itemId, cost, currentCoins }, 'Insufficient coins for purchase');
                return {
                    success: false,
                    reason: 'insufficient_coins',
                    remainingCoins: currentCoins,
                };
            }
            if (itemId !== 'freeze_streak') {
                logger.warn({ userId, itemId }, 'Unknown item requested for purchase');
                return {
                    success: false,
                    reason: 'unknown_item',
                    remainingCoins: currentCoins,
                };
            }
            transaction.update(userRef, {
                coins: currentCoins - cost,
                freezeStreaks: Number(userData.freezeStreaks ?? 0) + 1,
                updatedAt: new Date(),
            });
            logger.info({ userId, itemId, cost, remainingCoins: currentCoins - cost }, 'Item purchased successfully');
            return {
                success: true,
                remainingCoins: currentCoins - cost,
            };
        });
    }
    catch (error) {
        logger.error({ err: error, userId, itemId }, 'Error processing purchase');
        return { success: false, reason: 'error' };
    }
};
//# sourceMappingURL=economy.service.old.js.map