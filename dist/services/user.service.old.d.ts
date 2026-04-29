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
export declare const toPublicUserProfile: (user: User) => PublicUserProfile;
export declare const getUserById: (userId: string) => Promise<User | null>;
export declare const ensureUserExists: (input: SyncUserInput) => Promise<User>;
export declare const linkChildToParent: (parentInput: SyncUserInput, childCode: string) => Promise<{
    parent: User;
    child: User | null;
    alreadyLinked: boolean;
}>;
