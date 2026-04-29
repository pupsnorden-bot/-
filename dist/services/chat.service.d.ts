import { type PublicUserProfile, type SyncUserInput } from './user.service.js';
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
export declare const saveChatLog: (userId: string, message: string, aiResponse: AIResponse) => Promise<void>;
export declare const getChatLimits: (userId: string) => Promise<ChatLimits>;
export declare const getChatHistory: (userId: string) => Promise<{
    items: ChatHistoryItem[];
    limits: ChatLimits;
}>;
export declare const processStudentMessage: ({ userId, message, user, }: ProcessChatInput) => Promise<ProcessChatResult>;
