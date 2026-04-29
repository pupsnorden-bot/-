import { getDb } from '../libs/db.js';
import { logger } from '../libs/logger.js';
const compactObject = (value) => {
    return Object.fromEntries(Object.entries(value).filter(([, entryValue]) => entryValue !== undefined && entryValue !== null));
};
const normalizeTelegramId = (value) => {
    const telegramId = Number(value);
    if (!Number.isFinite(telegramId) || telegramId <= 0) {
        throw new Error('Invalid Telegram ID');
    }
    return Math.trunc(telegramId);
};
const toTelegramIdBigInt = (value) => BigInt(normalizeTelegramId(value));
export const findUserRecordByTelegramId = async (telegramId) => {
    const prisma = getDb();
    return prisma.user.findUnique({
        where: { telegramId: toTelegramIdBigInt(telegramId) },
    });
};
export const findUserRecordByExternalId = async (externalId) => {
    const prisma = getDb();
    const normalizedExternalId = externalId.trim();
    if (!normalizedExternalId) {
        return null;
    }
    const userById = await prisma.user.findUnique({
        where: { id: normalizedExternalId },
    });
    if (userById) {
        return userById;
    }
    if (!/^\d+$/.test(normalizedExternalId)) {
        return null;
    }
    return prisma.user.findUnique({
        where: { telegramId: BigInt(normalizedExternalId) },
    });
};
export const requireUserRecordByExternalId = async (externalId) => {
    const user = await findUserRecordByExternalId(externalId);
    if (!user) {
        throw new Error('User not found');
    }
    return user;
};
export const ensureUserExists = async (input) => {
    const prisma = getDb();
    const telegramId = normalizeTelegramId(input.telegramId);
    const updateData = compactObject({
        username: input.username,
        firstName: input.firstName,
        lastName: input.lastName,
        role: input.role,
        parentId: input.parentId,
    });
    const user = await prisma.user.upsert({
        where: { telegramId: BigInt(telegramId) },
        create: {
            telegramId: BigInt(telegramId),
            username: input.username,
            firstName: input.firstName,
            lastName: input.lastName,
            role: input.role ?? 'student',
            parentId: input.parentId,
        },
        update: updateData,
    });
    if (Object.keys(updateData).length > 0) {
        logger.info({ userId: user.id, telegramId }, 'User synchronized');
    }
    else {
        logger.info({ userId: user.id, telegramId }, 'User ensured');
    }
    return toPublicUserProfile(await refreshExpiredProStatus(user));
};
export const getUserById = async (userId) => {
    const user = await findUserRecordByExternalId(userId);
    return user ? toPublicUserProfile(await refreshExpiredProStatus(user)) : null;
};
export const linkChildToParent = async (parentInput, childCode) => {
    const prisma = getDb();
    const parent = await ensureUserExists({
        ...parentInput,
        role: 'parent',
    });
    const normalizedChildCode = childCode.trim();
    if (!normalizedChildCode) {
        throw new Error('Child code is required');
    }
    const child = await findUserRecordByExternalId(normalizedChildCode);
    if (!child) {
        return { parent, child: null, alreadyLinked: false };
    }
    if (child.id === parent.id) {
        throw new Error('Родитель не может привязать сам себя');
    }
    const alreadyLinked = child.parentId === parent.id;
    if (!alreadyLinked) {
        await prisma.user.update({
            where: { id: child.id },
            data: { parentId: parent.id },
        });
        logger.info({ parentId: parent.id, childId: child.id }, 'Child linked to parent');
    }
    const updatedChild = await prisma.user.findUnique({
        where: { id: child.id },
    });
    return {
        parent,
        child: updatedChild ? toPublicUserProfile(updatedChild) : null,
        alreadyLinked,
    };
};
export const toPublicUserProfile = (user) => ({
    id: user.id,
    telegramId: Number(user.telegramId),
    username: user.username ?? undefined,
    firstName: user.firstName ?? undefined,
    lastName: user.lastName ?? undefined,
    role: user.role,
    parentId: user.parentId ?? undefined,
    xp: user.xp,
    level: user.level,
    coins: user.coins,
    streak: user.streak,
    freezeStreaks: user.freezeStreaks,
    isPro: user.isPro,
    proExpiry: user.proExpiry?.toISOString(),
});
const refreshExpiredProStatus = async (user) => {
    if (!user.isPro || !user.proExpiry || user.proExpiry > new Date()) {
        return user;
    }
    const prisma = getDb();
    return prisma.user.update({
        where: { id: user.id },
        data: {
            isPro: false,
            proExpiry: null,
        },
    });
};
//# sourceMappingURL=user.service.js.map