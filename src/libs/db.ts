import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { logger } from './logger.js';

let prisma: PrismaClient | null = null;

export const initDb = (): void => {
  try {
    if (!prisma) {
      const connectionString = process.env.DATABASE_URL?.trim();

      if (!connectionString) {
        throw new Error('DATABASE_URL is not defined in environment variables');
      }

      const adapter = new PrismaPg({ connectionString });

      prisma = new PrismaClient({
        adapter,
        log: [
          { level: 'error', emit: 'stdout' },
          { level: 'warn', emit: 'stdout' },
        ],
      });
      logger.info('Database initialized successfully (PostgreSQL via Prisma)');
    }
  } catch (error) {
    logger.error({ err: error }, 'Failed to initialize database');
    throw error;
  }
};

export const getDb = (): PrismaClient => {
  if (!prisma) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return prisma;
};

export const closeDb = async (): Promise<void> => {
  if (prisma) {
    await prisma.$disconnect();
    logger.info('Database connection closed');
  }
};
