import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { toErrorBody, AppError } from '../src/common/errors';
import { inArabic, problemOf } from '../src/common/problems';

describe('field messages', () => {
  it('all exist in Arabic', () => {
    const missing = new Set<string>();
    for (const f of readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((x) => x.endsWith('.ts') && !x.endsWith('problems.ts'))) for (const line of readFileSync(`src/${f}`, 'utf8').split('\n')) {
      if (!/\b(?:problem:|wrong\(|fail\(|stop\(|\.regex\(|\.min\(\d+, '|\.refine\()/.test(line)) continue;
      for (const m of line.matchAll(/(['`])([A-Z](?:(?!\1).)* (?:(?!\1).)*)\1/g)) {
        const text = m[2]!.replace(/\$\{[^}]*\}/g, '7'); if (/^(Header|Text|Money|Search|Only|Send|Send|At most 1 MB describe)/.test(text) || /describe\(\s*$/.test(line.slice(0, m.index))) continue;
        if (inArabic(text) === text) missing.add(text);
      }
    }
    expect([...missing]).toEqual([]);
  });
  it('are written for people, not for programmers', () => {
    const say = (s: z.ZodType, v: unknown) => problemOf(s.safeParse(v).error!.issues[0]!);
    expect(say(z.string().min(2), '')).toBe('Fill this in'); expect(say(z.string(), undefined)).toBe('Fill this in'); expect(say(z.string().max(5), '123456')).toBe('At most 5 characters');
    expect(say(z.int().min(1), 0)).toBe('Must be 1 or more'); expect(say(z.email(), 'x')).toBe('Use an email such as name@example.com'); expect(say(z.uuid(), '')).toBe('Choose one'); expect(say(z.enum(['a']), '')).toBe('Choose one'); expect(say(z.iso.datetime({ offset: true }), '')).toBe('Choose a date and a time');
    expect(say(z.string().regex(/a/, 'Use the letter a'), 'b')).toBe('Use the letter a');
  });
  it('come in the language of the reader, with their numbers', () => {
    const e = new AppError('validation', [{ row: 3, field: 'quantity', problem: 'Use a whole number from 1 to 500' }]);
    expect(toErrorBody(e, 'ar').body.details).toEqual([{ row: 3, field: 'quantity', problem: 'استخدم عددا صحيحا من 1 إلى 500' }]);
    expect(toErrorBody(e, 'en').body.details).toEqual([{ row: 3, field: 'quantity', problem: 'Use a whole number from 1 to 500' }]);
  });
});
it('limits of money and percent are told in SAR and percent', () => {
  const say = (field: string, v: number) => problemOf(z.object({ [field]: z.int().min(100).max(10_000) }).safeParse({ [field]: v }).error!.issues[0]!);
  expect(say('amountHalalas', 0)).toBe('Must be SAR 1 or more'); expect(say('marginBps', 100_000)).toBe('Must be 100% or less'); expect(say('vehicleCount', 0)).toBe('Must be 100 or more'); expect(say('vehicleCount', 2.5)).toBe('Use a whole number');
});
