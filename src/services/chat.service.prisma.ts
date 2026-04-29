import { PrismaClient } from '@prisma/client';
import { getDb } from '../libs/db.js';
import { getAIResponse } from './ai.service.js';
import { addXP, addCoins } from './economy.service.js';
import { logger } from '../libs/logger.js';

export const processStudentMessage = async (
  userId: string,
  message: string,
): Promise<{
  reply: string;
  category: 'math' | 'physics' | 'psychology' | 'general';
  sentiment: number;
  userXP: number;
  userLevel: number;
  userCoins: number;
}> => {
  try {
    const prisma = getDb() as PrismaClient;

    const response = await getAIResponse(userId, message);

    // Save chat message
    await prisma.chatMessage.create({
      data: {
        userId,
        message,
        reply: response.reply,
        sentiment: response.sentiment ?? 0.5,
        category: response.category,
      },
    });

    // Add XP and coins
    const xpResult = await addXP(userId, 10);
    const coinsResult = await addCoins(userId, 5);

    logger.info({ userId, messageLength: message.length }, 'Chat message processed');

    return {
      reply: response.reply,
      category: response.category,
      sentiment: response.sentiment ?? 0.5,
      userXP: xpResult.newXp,
      userLevel: xpResult.newLevel,
      userCoins: coinsResult.newCoins,
    };
  } catch (error) {
    logger.error({ err: error, userId }, 'Failed to process student message');
    throw error;
  }
};
