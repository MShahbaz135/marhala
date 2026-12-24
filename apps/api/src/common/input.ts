import { ArgumentMetadata, Injectable } from '@nestjs/common';
import { ZodValidationPipe } from 'nestjs-zod';
import { AppError } from './errors';

/** Checks every body, query and address. An address such as `/orders/abc` has no form to correct: it simply does not exist. */
@Injectable()
export class InputPipe extends ZodValidationPipe {
  override transform(value: unknown, meta: ArgumentMetadata) {
    try { return super.transform(value, meta) as unknown; } catch (e) { if (meta.type === 'param') throw new AppError('not_found'); throw e; }
  }
}
