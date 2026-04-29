import { getDb } from '../libs/firebase.js';
import { logger } from '../libs/logger.js';
import type { User } from '../types/database.js';

export interface SyncUserInput {
  telegramId: number | string;
  username?: string;
  firstName?: string;
  lastName?: string;
  role?: User['role'];
  parentId?: string;
}

export interface PublicUserProfile {
  id: string;
  telegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  role: User['role'];
  parentId?: string;
  xp: number;
  level: number;
  coins: number;
  streak: number;
  freezeStreaks: number;
  isPro: boolean;
}

type TimestampLike = {
  toDate: () => Date;
};

const toDate = (value: unknown, fallback: Date): Date => {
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

  return fallback;
};

const compactObject = <T extends Record<string, unknown>>(value: T): T => {
  return Object.fromEntries(
    Object.entries(value).filter(([, entryValue]) => entryValue !== undefined),
  ) as T;
};

const normalizeUser = (userId: string, source: Partial<User>): User => {
  const now = new Date();

  return {
    id: userId,
    telegramId: Number(source.telegramId ?? userId),
    username: source.username,
    firstName: source.firstName,
    lastName: source.lastName,
    role: source.role ?? 'student',
    parentId: source.parentId,
    xp: Number(source.xp ?? 0),
    level: Number(source.level ?? 0),
    coins: Number(source.coins ?? 0),
    streak: Number(source.streak ?? 0),
    freezeStreaks: Number(source.freezeStreaks ?? 0),
    lastActive: toDate(source.lastActive, now),
    isPro: Boolean(source.isPro ?? false),
    proExpiry: source.proExpiry ? toDate(source.proExpiry, now) : undefined,
    createdAt: toDate(source.createdAt, now),
    updatedAt: toDate(source.updatedAt, now),
  };
};

export const toPublicUserProfile = (user: User): PublicUserProfile => ({
  id: user.id,
  telegramId: user.telegramId,
  username: user.username,
  firstName: user.firstName,
  lastName: user.lastName,
  role: user.role,
  parentId: user.parentId,
  xp: user.xp,
  level: user.level,
  coins: user.coins,
  streak: user.streak,
  freezeStreaks: user.freezeStreaks,
  isPro: user.isPro,
});

export const getUserById = async (userId: string): Promise<User | null> => {
  const db = getDb();
  const snapshot = await db.collection('users').doc(userId).get();

  if (!snapshot.exists) {
    return null;
  }

  return normalizeUser(userId, snapshot.data() as Partial<User>);
};

export const ensureUserExists = async (input: SyncUserInput): Promise<User> => {
  const telegramId = Number(input.telegramId);

  if (!Number.isFinite(telegramId)) {
    throw new Error('telegramId must be a finite number');
  }

  const userId = String(telegramId);
  const db = getDb();
  const userRef = db.collection('users').doc(userId);
  const snapshot = await userRef.get();
  const now = new Date();

  if (snapshot.exists) {
    const existingUser = normalizeUser(userId, snapshot.data() as Partial<User>);
    const nextUser = normalizeUser(userId, {
      ...existingUser,
      username: input.username ?? existingUser.username,
      firstName: input.firstName ?? existingUser.firstName,
      lastName: input.lastName ?? existingUser.lastName,
      role: input.role ?? existingUser.role,
      parentId: input.parentId ?? existingUser.parentId,
      updatedAt: now,
    });

    await userRef.set(compactObject(nextUser as unknown as Record<string, unknown>), {
      merge: true,
    });
    return nextUser;
  }

  const newUser = normalizeUser(userId, {
    telegramId,
    username: input.username,
    firstName: input.firstName,
    lastName: input.lastName,
    role: input.role ?? 'student',
    parentId: input.parentId,
    xp: 0,
    level: 0,
    coins: 0,
    streak: 0,
    freezeStreaks: 0,
    lastActive: now,
    isPro: false,
    createdAt: now,
    updatedAt: now,
  });

  await userRef.set(compactObject(newUser as unknown as Record<string, unknown>));
  logger.info({ userId }, 'New user created');

  return newUser;
};

export const linkChildToParent = async (
  parentInput: SyncUserInput,
  childCode: string,
): Promise<{ parent: User; child: User | null; alreadyLinked: boolean }> => {
  const parent = await ensureUserExists({
    ...parentInput,
    role: 'parent',
  });

  const childId = childCode.trim();

  if (!childId) {
    throw new Error('Child code is required');
  }

  if (childId === parent.id) {
    throw new Error('Ошибка валидации: родитель не может привязать сам себя');
  }

  const db = getDb();
  const parentRef = db.collection('users').doc(parent.id);
  const childRef = db.collection('users').doc(childId);

  return db.runTransaction(async (transaction) => {
    const childDoc = await transaction.get(childRef);

    if (!childDoc.exists) {
      return { parent, child: null, alreadyLinked: false };
    }

    const child = normalizeUser(childId, childDoc.data() as Partial<User>);
    const alreadyLinked = child.parentId === parent.id;

    transaction.set(
      parentRef,
      compactObject({
        role: 'parent',
        updatedAt: new Date(),
      }),
      { merge: true },
    );

    if (!alreadyLinked) {
      transaction.set(
        childRef,
        compactObject({
          parentId: parent.id,
          updatedAt: new Date(),
        }),
        { merge: true },
      );
    }

    return {
      parent: normalizeUser(parent.id, {
        ...parent,
        role: 'parent',
        updatedAt: new Date(),
      }),
      child: normalizeUser(childId, {
        ...child,
        parentId: parent.id,
        updatedAt: new Date(),
      }),
      alreadyLinked,
    };
  });
};
