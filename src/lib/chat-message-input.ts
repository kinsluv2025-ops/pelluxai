import { z } from 'zod';

export const chatMessageInput = z.object({
  conversationId: z.string().uuid(),
  role: z.literal('user'),
  content: z.string().min(1).max(16_000),
});