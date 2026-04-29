import { z } from 'zod';
export declare const AIResponseSchema: z.ZodObject<{
    text: z.ZodString;
    category: z.ZodEnum<["math", "physics", "psychology", "general"]>;
    sentiment: z.ZodNumber;
}, "strip", z.ZodTypeAny, {
    sentiment: number;
    category: "math" | "physics" | "psychology" | "general";
    text: string;
}, {
    sentiment: number;
    category: "math" | "physics" | "psychology" | "general";
    text: string;
}>;
export type AIResponse = z.infer<typeof AIResponseSchema>;
