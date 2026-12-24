import { applyDecorators, HttpCode, SetMetadata, Type } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ERRORS, ErrorCode } from './errors';
import { ErrorDto } from './dto';

type Options = { summary: string; details?: string; returns: Type; status?: 200 | 201 | 202; errors?: ErrorCode[] };
export const RETURNS = 'returns';
/** One decorator documents a route: what it does, what it returns and which errors to expect. */
export function Doc({ summary, details, returns, status = 200, errors = [] }: Options) {
  const byStatus = new Map<number, ErrorCode[]>();
  for (const code of errors) byStatus.set(ERRORS[code][0], [...(byStatus.get(ERRORS[code][0]) ?? []), code]);
  return applyDecorators(
    HttpCode(status),
    SetMetadata(RETURNS, returns), // the tests compare every real answer with this
    ApiOperation({ summary, description: details }),
    status === 201 ? ApiCreatedResponse({ type: returns }) : status === 202 ? ApiResponse({ status: 202, type: returns }) : ApiOkResponse({ type: returns }),
    ...[...byStatus].map(([s, codes]) => ApiResponse({ status: s, type: ErrorDto, description: codes.map((c) => `\`${c}\`: ${ERRORS[c][1]}`).join('<br>') })),
  );
}
