import { type User as PrismaUser } from '@prisma/client';
export interface SyncUserInput {
    telegramId: number | string;
    username?: string;
    firstName?: string;
    lastName?: string;
    role?: 'student' | 'parent';
    parentId?: string;
}
export interface PublicUserProfile {
    id: string;
    telegramId: number;
    username?: string;
    firstName?: string;
    lastName?: string;
    role: 'student' | 'parent';
    parentId?: string;
    xp: number;
    level: number;
    coins: number;
    streak: number;
    freezeStreaks: number;
    isPro: boolean;
    proExpiry?: string;
}
export declare const findUserRecordByTelegramId: (telegramId: number | string) => Promise<PrismaUser | null>;
export declare const findUserRecordByExternalId: (externalId: string) => Promise<PrismaUser | null>;
export declare const requireUserRecordByExternalId: (externalId: string) => Promise<PrismaUser>;
export declare const ensureUserExists: (input: SyncUserInput) => Promise<PublicUserProfile>;
export declare const getUserById: (userId: string) => Promise<PublicUserProfile | null>;
export declare const linkChildToParent: (parentInput: SyncUserInput, childCode: string) => Promise<{
    parent: PublicUserProfile;
    child: PublicUserProfile | null;
    alreadyLinked: boolean;
}>;
export declare const toPublicUserProfile: (user: PrismaUser) => PublicUserProfile;
