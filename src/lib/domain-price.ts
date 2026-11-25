import { z } from 'zod';

export const domainPriceSchema = z.number().int().min(99).max(100000000);