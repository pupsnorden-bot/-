import { z } from 'zod';

export const AIResponseSchema = z.object({
  text: z.string().min(1),
  category: z.enum(['math', 'physics', 'psychology', 'general']),
  sentiment: z.number().min(0).max(1)
});

export type AIResponse = z.infer<typeof AIResponseSchema>;