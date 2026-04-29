import { PrismaClient } from '@prisma/client';
import { awardCoins, awardXP } from './economy.service.js';
import { getAIResponse } from './ai.service.js';
import { getDb } from '../libs/db.js';
import { logger } from '../libs/logger.js';
import {
  FREE_CHAT_HISTORY_LIMIT,
  FREE_WEEKLY_QUESTION_LIMIT,
  PRO_CHAT_HISTORY_LIMIT,
} from '../config/constants.js';
import {
  ensureUserExists,
  getUserById,
  type PublicUserProfile,
  type SyncUserInput,
} from './user.service.js';
import type { AIResponse } from '../validators/ai-response.schema.js';

export interface ProcessChatInput {
  userId: string;
  message: string;
  user?: SyncUserInput;
}

export interface ProcessChatResult extends AIResponse {
  user?: PublicUserProfile;
  limits?: ChatLimits;
}

export interface ChatHistoryItem {
  id: string;
  message: string;
  reply: string | null;
  category?: string;
  sentiment: number;
  createdAt: string;
}

export interface ChatLimits {
  weeklyLimit: number | null;
  usedThisWeek: number;
  remainingThisWeek: number | null;
  historyLimit: number;
}

const getStartOfWeek = (): Date => {
  const now = new Date();
  const start = new Date(now);
  const day = start.getDay();
  const diff = day === 0 ? 6 : day - 1;
  start.setDate(start.getDate() - diff);
  start.setHours(0, 0, 0, 0);
  return start;
};

const resolveActor = async ({
  userId,
  user,
}: Pick<ProcessChatInput, 'userId' | 'user'>): Promise<PublicUserProfile> => {
  if (user) {
    return ensureUserExists(user);
  }

  const existingUser = await getUserById(userId);

  if (existingUser) {
    return existingUser;
  }

  if (!/^\d+$/.test(userId)) {
    throw new Error('Unable to resolve user profile');
  }

  return ensureUserExists({ telegramId: Number(userId) });
};

export const saveChatLog = async (
  userId: string,
  message: string,
  aiResponse: AIResponse,
): Promise<void> => {
  try {
    const prisma = getDb() as PrismaClient;

    await prisma.chatMessage.create({
      data: {
        userId,
        message,
        reply: aiResponse.text,
        sentiment: aiResponse.sentiment,
        category: aiResponse.category,
      },
    });

    logger.info({ userId, category: aiResponse.category }, 'Chat log saved');
  } catch (error) {
    logger.error({ err: error, userId }, 'Error saving chat log');
    throw error;
  }
};

export const getChatLimits = async (userId: string): Promise<ChatLimits> => {
  const prisma = getDb() as PrismaClient;
  const user = await resolveActor({ userId, user: undefined });
  const usedThisWeek = await prisma.chatMessage.count({
    where: {
      userId: user.id,
      createdAt: {
        gte: getStartOfWeek(),
      },
    },
  });

  return {
    weeklyLimit: user.isPro ? null : FREE_WEEKLY_QUESTION_LIMIT,
    usedThisWeek,
    remainingThisWeek: user.isPro ? null : Math.max(FREE_WEEKLY_QUESTION_LIMIT - usedThisWeek, 0),
    historyLimit: user.isPro ? PRO_CHAT_HISTORY_LIMIT : FREE_CHAT_HISTORY_LIMIT,
  };
};

export const getChatHistory = async (userId: string): Promise<{ items: ChatHistoryItem[]; limits: ChatLimits }> => {
  const prisma = getDb() as PrismaClient;
  const currentUser = await resolveActor({ userId, user: undefined });
  const limits = await getChatLimits(currentUser.id);

  const items = await prisma.chatMessage.findMany({
    where: { userId: currentUser.id },
    orderBy: { createdAt: 'desc' },
    take: limits.historyLimit,
  });

  return {
    items: items
      .reverse()
      .map((item) => ({
        id: item.id,
        message: item.message,
        reply: item.reply,
        category: item.category ?? undefined,
        sentiment: item.sentiment,
        createdAt: item.createdAt.toISOString(),
      })),
    limits,
  };
};

export const processStudentMessage = async ({
  userId,
  message,
  user,
}: ProcessChatInput): Promise<ProcessChatResult> => {
  try {
    const currentUser = await resolveActor({ userId, user });
    const limits = await getChatLimits(currentUser.id);

    if (!currentUser.isPro && limits.usedThisWeek >= FREE_WEEKLY_QUESTION_LIMIT) {
      const error = new Error('FREE_LIMIT_REACHED');
      logger.info({ userId: currentUser.id, usedThisWeek: limits.usedThisWeek }, 'Free weekly limit reached');
      throw error;
    }

    const aiResponse = await getAIResponse(message, currentUser.id, {
      isPro: currentUser.isPro,
    });

    await saveChatLog(currentUser.id, message, aiResponse);
    await awardXP(currentUser.id);
    await awardCoins(currentUser.id);

    const updatedUser = await getUserById(currentUser.id);
    const updatedLimits = await getChatLimits(currentUser.id);

    return {
      ...aiResponse,
      user: updatedUser ?? currentUser,
      limits: updatedLimits,
    };
  } catch (error) {
    logger.error({ err: error, userId }, 'Error processing student message');
    throw error;
  }
};
