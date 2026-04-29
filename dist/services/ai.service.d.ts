import { type AIResponse } from '../validators/ai-response.schema.js';
interface AIRequestOptions {
    isPro?: boolean;
}
export declare const getAIResponse: (message: string, userId: string, options?: AIRequestOptions) => Promise<AIResponse>;
export declare const getAICompletion: (prompt: string) => Promise<string>;
export {};
