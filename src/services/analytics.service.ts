import { PrismaClient, type ChatMessage, type User } from '@prisma/client';
import cron from 'node-cron';
import type { Telegraf } from 'telegraf';
import { getDb } from '../libs/db.js';
import { logger } from '../libs/logger.js';
import { getAICompletion } from './ai.service.js';
import { findUserRecordByExternalId } from './user.service.js';

export interface ParentDashboardSummary {
  moodData: Array<{ date: string; mood: number }>;
  avgSentiment: number;
  activeDays: number;
  coins: number;
  isPro: boolean;
  totalMessages: number;
  linkedChildren: number;
  mostActiveCategory: string;
}

interface MoodBucket {
  key: string;
  date: string;
  totalSentiment: number;
  count: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  math: 'Математика',
  physics: 'Физика',
  psychology: 'Психология',
  general: 'Общие вопросы',
};

const formatDayKey = (date: Date): string => date.toISOString().slice(0, 10);

const formatDayLabel = (date: Date): string => {
  const formatted = new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1, 3);
};

const buildMoodBuckets = (days: number): MoodBucket[] => {
  const buckets: MoodBucket[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - offset);

    buckets.push({
      key: formatDayKey(date),
      date: formatDayLabel(date),
      totalSentiment: 0,
      count: 0,
    });
  }

  return buckets;
};

const getMostActiveCategory = (categoryCount: Record<string, number>): string => {
  let maxCount = 0;
  let mostActive = 'general';

  for (const [category, count] of Object.entries(categoryCount)) {
    if (count > maxCount) {
      maxCount = count;
      mostActive = category;
    }
  }

  return CATEGORY_LABELS[mostActive] ?? CATEGORY_LABELS.general;
};

const getChildrenForParent = async (parentId: string): Promise<User[]> => {
  const prisma = getDb() as PrismaClient;

  return prisma.user.findMany({
    where: { parentId },
    orderBy: { createdAt: 'asc' },
  });
};

const getChatLogsForUser = async (userId: string, since: Date): Promise<ChatMessage[]> => {
  const prisma = getDb() as PrismaClient;

  return prisma.chatMessage.findMany({
    where: {
      userId,
      createdAt: {
        gte: since,
      },
    },
    orderBy: { createdAt: 'asc' },
  });
};

const buildAdvicePrompt = (childName: string, chatLogs: ChatMessage[], days: number): string => {
  const transcript = chatLogs
    .map(
      (log) =>
        `Сообщение: ${log.message}\nОтвет ассистента: ${log.reply ?? 'Ответ не сохранён'}\nКатегория: ${log.category ?? 'general'}\nТон: ${log.sentiment ?? 0}`,
    )
    .join('\n\n');

  return `Ты помогаешь родителю понять учебный прогресс ребёнка.
Ребёнка зовут: ${childName}.
Период анализа: последние ${days} дней.

История диалога:
${transcript}

Дай 3 коротких и конкретных совета для родителя на русском языке.
Пиши тёплым, спокойным стилем, без JSON и без markdown-обёрток.
Каждый совет начни с новой строки с маркера "- ".`;
};

const buildReportText = (params: {
  childName: string;
  title: string;
  avgSentiment: number;
  totalMessages: number;
  mostActiveCategory: string;
  advice: string;
}): string => {
  const { childName, title, avgSentiment, totalMessages, mostActiveCategory, advice } = params;

  return [
    title,
    '',
    `Ребёнок: ${childName}`,
    `Среднее настроение: ${(avgSentiment * 100).toFixed(1)}%`,
    `Самая активная тема: ${mostActiveCategory}`,
    `Всего сообщений: ${totalMessages}`,
    '',
    'Рекомендации Nexus-Бро:',
    advice,
  ].join('\n');
};

const buildLightweightAdvice = (mostActiveCategory: string): string => {
  return [
    `- Сейчас лучше поддерживать ритм без давления и коротко обсуждать тему "${mostActiveCategory}" после занятий.`,
    '- Отмечайте не только результат, но и попытки разобраться самостоятельно: это укрепляет уверенность.',
    '- Если трудность повторяется, дробите материал на короткие сессии по 10-15 минут с понятным итогом.',
  ].join('\n');
};

const buildChildReport = async (
  child: User,
  days: number,
): Promise<{
  text: string;
  totalMessages: number;
} | null> => {
  const since = new Date();
  since.setDate(since.getDate() - days);

  const chatLogs = await getChatLogsForUser(child.id, since);

  if (!chatLogs.length) {
    return null;
  }

  const categoryCount: Record<string, number> = {};
  let totalSentiment = 0;

  for (const log of chatLogs) {
    totalSentiment += Number(log.sentiment ?? 0);

    if (log.category) {
      categoryCount[log.category] = (categoryCount[log.category] ?? 0) + 1;
    }
  }

  const mostActiveCategory = getMostActiveCategory(categoryCount);
  const childName = child.firstName ?? child.username ?? `Ученик ${child.id}`;
  const advice =
    chatLogs.length < 4
      ? buildLightweightAdvice(mostActiveCategory)
      : await getAICompletion(buildAdvicePrompt(childName, chatLogs, days));

  return {
    text: buildReportText({
      childName,
      title: days >= 7 ? 'Еженедельный отчёт по прогрессу' : 'Экспресс-отчёт по прогрессу',
      avgSentiment: totalSentiment / chatLogs.length,
      totalMessages: chatLogs.length,
      mostActiveCategory,
      advice,
    }),
    totalMessages: chatLogs.length,
  };
};

export const generateWeeklyReports = async (bot: Telegraf): Promise<void> => {
  try {
    const prisma = getDb() as PrismaClient;
    const parents = await prisma.user.findMany({
      where: { role: 'parent' },
      orderBy: { createdAt: 'asc' },
    });

    for (const parent of parents) {
      const children = await getChildrenForParent(parent.id);

      for (const child of children) {
        try {
          const report = await buildChildReport(child, 7);

          if (!report) {
            continue;
          }

          await bot.telegram.sendMessage(parent.telegramId.toString(), report.text);
          logger.info({ parentId: parent.id, childId: child.id }, 'Weekly report sent to parent');
        } catch (error) {
          logger.error({ err: error, parentId: parent.id, childId: child.id }, 'Failed to build weekly report');
        }
      }
    }
  } catch (error) {
    logger.error({ err: error }, 'Error generating weekly reports');
  }
};

export const initAnalyticsCron = (bot: Telegraf): void => {
  cron.schedule(
    '0 20 * * 0',
    async () => {
      logger.info('Running weekly parent report generation');
      await generateWeeklyReports(bot);
    },
    {
      timezone: 'Europe/Moscow',
    },
  );

  logger.info('Analytics cron job initialized');
};

export const generateReportOnDemand = async (
  parentExternalId: string,
  bot: Telegraf,
): Promise<boolean> => {
  try {
    const parent = await findUserRecordByExternalId(parentExternalId);

    if (!parent || parent.role !== 'parent') {
      logger.warn({ parentExternalId }, 'Parent not found for on-demand report');
      return false;
    }

    const children = await getChildrenForParent(parent.id);

    if (!children.length) {
      await bot.telegram.sendMessage(
        parent.telegramId.toString(),
        'У тебя пока нет привязанных детей, поэтому отчёт сформировать нельзя.',
      );
      return true;
    }

    let sentReports = 0;

    for (const child of children) {
      const report = await buildChildReport(child, 3);

      if (!report) {
        continue;
      }

      await bot.telegram.sendMessage(parent.telegramId.toString(), report.text);
      sentReports += 1;
    }

    if (!sentReports) {
      await bot.telegram.sendMessage(
        parent.telegramId.toString(),
        'За последние 3 дня не нашлось сообщений для анализа. Как только появится активность, я соберу отчёт.',
      );
    }

    return true;
  } catch (error) {
    logger.error({ err: error, parentExternalId }, 'Error generating on-demand report');
    return false;
  }
};

export const getParentDashboardSummary = async (
  parentExternalId: string,
): Promise<ParentDashboardSummary> => {
  const prisma = getDb() as PrismaClient;
  const parent = await findUserRecordByExternalId(parentExternalId);

  if (!parent || parent.role !== 'parent') {
    throw new Error('Parent profile not found');
  }

  const children = await getChildrenForParent(parent.id);
  const childIds = children.map((child) => child.id);
  const since = new Date();
  since.setDate(since.getDate() - 7);

  const allLogs =
    childIds.length > 0
      ? await prisma.chatMessage.findMany({
          where: {
            userId: { in: childIds },
            createdAt: { gte: since },
          },
          orderBy: { createdAt: 'asc' },
        })
      : [];

  const buckets = buildMoodBuckets(7);
  const categoryCount: Record<string, number> = {};
  let totalSentiment = 0;

  for (const log of allLogs) {
    totalSentiment += Number(log.sentiment ?? 0);

    if (log.category) {
      categoryCount[log.category] = (categoryCount[log.category] ?? 0) + 1;
    }

    const bucket = buckets.find((item) => item.key === formatDayKey(log.createdAt));

    if (bucket) {
      bucket.totalSentiment += Number(log.sentiment ?? 0);
      bucket.count += 1;
    }
  }

  return {
    moodData: buckets.map((bucket) => ({
      date: bucket.date,
      mood: bucket.count ? bucket.totalSentiment / bucket.count : 0,
    })),
    avgSentiment: allLogs.length ? totalSentiment / allLogs.length : 0,
    activeDays: buckets.filter((bucket) => bucket.count > 0).length,
    coins: parent.coins,
    isPro: parent.isPro,
    totalMessages: allLogs.length,
    linkedChildren: children.length,
    mostActiveCategory: getMostActiveCategory(categoryCount),
  };
};
