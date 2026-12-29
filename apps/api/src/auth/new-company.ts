import { z } from 'zod';
import { email, name, phone } from '../common/dto';
import { companyKind } from '../db/schema';

/** A company and its first person. People send this when they sign up, and staff when they add a company. */
export const NewCompany = z.object({
  company: z.object({
    kind: z.enum(companyKind.enumValues), nameEn: name, nameAr: name,
    crNumber: z.string().regex(/^\d{10}$/, 'Ten digits').meta({ example: '1010123456' }),
    taxNumber: z.string().regex(/^3\d{13}3$/, 'Fifteen digits, starting and ending with 3').optional(),
    cityId: z.int().positive().optional(),
  }),
  user: z.object({ fullName: name, phone, email, password: z.string().min(10, 'Use at least 10 characters').max(200), locale: z.enum(['en', 'ar']).default('en') }),
});
