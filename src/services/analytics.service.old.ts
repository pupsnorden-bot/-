import cron from 'node-cron';
import { getDb } from '../libs/firebase.js';
import { logger } from '../libs/logger.js';
import { getAICompletion } from './ai.service.js';
import type { ChatLog, User } from '../types/database.js';

interface ChildRecord {
  id: string;
  data: Partial<User>;
}

interface MoodBucket {
  key: string;
  date: string;
  totalSentiment: number;
  count: number;
}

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

type TimestampLike = {
  toDate: () => Date;
};

const CATEGORY_LABELS: Record<string, string> = {
  math: 'Математика',
  physics: 'Физика',
  psychology: 'Психология',
  general: 'Общие вопросы',
};

const toDate = (value: unknown): Date => {
  if (value instanceof Date) {
    return value;
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as TimestampLike).toDate === 'function'
  ) {
    return (value as TimestampLike).toDate();
  }

  return new Date();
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

const getChildrenForParent = async (parentId: string): Promise<ChildRecord[]> => {
  const db = getDb();
  const snapshot = await db.collection('users').where('parentId', '==', parentId).get();

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    data: doc.data() as Partial<User>,
  }));
};

const getChatLogsForUser = async (userId: string, since: Date): Promise<ChatLog[]> => {
  const db = getDb();
  const snapshot = await db
    .collection('chat_logs')
    .where('userId', '==', userId)
    .where('timestamp', '>=', since)
    .orderBy('timestamp', 'asc')
    .get();

  return snapshot.docs.map((doc) => doc.data() as ChatLog);
};

const buildAdvicePrompt = (childName: string, chatLogs: ChatLog[], days: number): string => {
  const transcript = chatLogs
    .map(
      (log) =>
        `Сообщение: ${log.message}\nОтвет ассистента: ${log.response}\nКатегория: ${log.category ?? 'general'}\nТон: ${log.sentiment ?? 0}`,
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

const buildChildReport = async (
  child: ChildRecord,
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

  const childName = child.data.firstName ?? child.data.username ?? `Ученик ${child.id}`;
  const advice = await getAICompletion(buildAdvicePrompt(childName, chatLogs, days));
  const mostActiveCategory = getMostActiveCategory(categoryCount);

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

export const initAnalyticsCron = (bot: any): void => {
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

export const generateWeeklyReports = async (bot: any): Promise<void> => {
  try {
    const db = getDb();
    const parentsSnapshot = await db.collection('users').where('role', '==', 'parent').get();

    for (const parentDoc of parentsSnapshot.docs) {
      const parentId = parentDoc.id;
      const children = await getChildrenForParent(parentId);

      for (const child of children) {
        try {
          const report = await buildChildReport(child, 7);

          if (!report) {
            continue;
          }

          await bot.telegram.sendMessage(parentId, report.text);
          logger.info({ parentId, childId: child.id }, 'Weekly report sent to parent');
        } catch (error) {
          logger.error({ err: error, parentId, childId: child.id }, 'Failed to build weekly report');
        }
      }
    }
  } catch (error) {
    logger.error({ err: error }, 'Error generating weekly reports');
  }
};

export const generateReportOnDemand = async (parentId: string, bot: any): Promise<boolean> => {
  try {
    const db = getDb();
    const parentDoc = await db.collection('users').doc(parentId).get();

    if (!parentDoc.exists) {
      logger.warn({ parentId }, 'Parent not found for on-demand report');
      return false;
    }

    const children = await getChildrenForParent(parentId);

    if (!children.length) {
      await bot.telegram.sendMessage(
        parentId,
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

      await bot.telegram.sendMessage(parentId, report.text);
      sentReports += 1;
    }

    if (!sentReports) {
      await bot.telegram.sendMessage(
        parentId,
        'За последние 3 дня не нашлось сообщений для анализа. Как только появится активность, я соберу отчёт.',
      );
    }

    return true;
  } catch (error) {
    logger.error({ err: error, parentId }, 'Error generating on-demand report');
    return false;
  }
};

export const getParentDashboardSummary = async (
  parentId: string,
): Promise<ParentDashboardSummary> => {
  const db = getDb();
  const parentDoc = await db.collection('users').doc(parentId).get();

  if (!parentDoc.exists) {
    throw new Error('Parent profile not found');
  }

  const parent = parentDoc.data() as Partial<User>;
  const children = await getChildrenForParent(parentId);
  const since = new Date();
  since.setDate(since.getDate() - 7);

  const allLogs = (
    await Promise.all(children.map((child) => getChatLogsForUser(child.id, since)))
  ).flat();

  const buckets = buildMoodBuckets(7);
  const categoryCount: Record<string, number> = {};
  let totalSentiment = 0;

  for (const log of allLogs) {
    totalSentiment += Number(log.sentiment ?? 0);

    if (log.category) {
      categoryCount[log.category] = (categoryCount[log.category] ?? 0) + 1;
    }

    const bucket = buckets.find((item) => item.key === formatDayKey(toDate(log.timestamp)));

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
    coins: Number(parent.coins ?? 0),
    isPro: Boolean(parent.isPro ?? false),
    totalMessages: allLogs.length,
    linkedChildren: children.length,
    mostActiveCategory: getMostActiveCategory(categoryCount),
  };
};
