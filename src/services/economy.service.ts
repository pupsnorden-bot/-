import { PrismaClient } from '@prisma/client';
import {
  COINS_FOR_FREEZE,
  COINS_PER_MESSAGE,
  LEVEL_FORMULA_CONSTANT,
  PARENT_REPORT_COIN_COST,
  PRO_COINS_MULTIPLIER,
  PRO_XP_MULTIPLIER,
  XP_PER_MESSAGE,
} from '../config/constants.js';
import { getDb } from '../libs/db.js';
import { logger } from '../libs/logger.js';
import { findUserRecordByExternalId } from './user.service.js';

export interface PurchaseResult {
  success: boolean;
  reason?: 'user_not_found' | 'insufficient_coins' | 'unknown_item' | 'error';
  remainingCoins?: number;
}

const calculateLevel = (xp: number): number => {
  return xp < 0 ? 0 : Math.max(1, Math.floor(LEVEL_FORMULA_CONSTANT * Math.sqrt(xp)));
};

export const addXP = async (
  userId: string,
  amount: number = XP_PER_MESSAGE,
): Promise<{ newXp: number; newLevel: number }> => {
  const prisma = getDb() as PrismaClient;
  const user = await findUserRecordByExternalId(userId);

  if (!user) {
    return { newXp: 0, newLevel: 1 };
  }

  const normalizedAmount = user.isPro ? amount * PRO_XP_MULTIPLIER : amount;
  const newXp = user.xp + normalizedAmount;
  const newLevel = calculateLevel(newXp);

  await prisma.user.update({
    where: { id: user.id },
    data: {
      xp: newXp,
      level: newLevel,
    },
  });

  return { newXp, newLevel };
};

export const addCoins = async (
  userId: string,
  amount: number = COINS_PER_MESSAGE,
): Promise<{ newCoins: number }> => {
  const prisma = getDb() as PrismaClient;
  const user = await findUserRecordByExternalId(userId);

  if (!user) {
    return { newCoins: 0 };
  }

  const normalizedAmount = user.isPro ? amount * PRO_COINS_MULTIPLIER : amount;
  const newCoins = user.coins + normalizedAmount;

  await prisma.user.update({
    where: { id: user.id },
    data: { coins: newCoins },
  });

  return { newCoins };
};

export const awardXP = addXP;
export const awardCoins = addCoins;

export const purchaseItem = async (
  userId: string,
  itemId: string,
  price?: number,
): Promise<PurchaseResult> => {
  try {
    const prisma = getDb() as PrismaClient;
    const user = await findUserRecordByExternalId(userId);

    if (!user) {
      return { success: false, reason: 'user_not_found' };
    }

    const itemPrice =
      price ??
      (itemId === 'freeze_streak'
        ? COINS_FOR_FREEZE
        : itemId === 'parent_report'
          ? PARENT_REPORT_COIN_COST
          : null);

    if (itemPrice === null) {
      return { success: false, reason: 'unknown_item', remainingCoins: user.coins };
    }

    if (user.coins < itemPrice) {
      return {
        success: false,
        reason: 'insufficient_coins',
        remainingCoins: user.coins,
      };
    }

    const nextCoins = user.coins - itemPrice;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        coins: nextCoins,
        freezeStreaks:
          itemId === 'freeze_streak'
            ? {
                increment: 1,
              }
            : undefined,
      },
    });

    return { success: true, remainingCoins: nextCoins };
  } catch (error) {
    logger.error({ err: error, userId, itemId }, 'Purchase failed');
    return { success: false, reason: 'error' };
  }
};
