import { Body, Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { Actor, Allow, AllowPending, Me, Needs, PERMISSIONS, Public, STAFF } from '../common/access';
import { Doc } from '../common/docs';
import { email, IdParam, name, OkDto, phone, uuid } from '../common/dto';
import { AppError } from '../common/errors';
import { config } from '../config';
import { companyKind, companyStatus, userRole } from '../db/schema';
import { AuthService } from './auth.service';
import { REFRESH_DAYS } from './tokens';

const password = z.string().min(10, 'Use at least 10 characters').max(200);
const code = z.string().regex(/^\d{6}$/).meta({ example: '123456' });
const locale = z.enum(['en', 'ar']).default('en');

class SignUpDto extends createZodDto(z.object({
  company: z.object({
    kind: z.enum(companyKind.enumValues), nameEn: name, nameAr: name,
    crNumber: z.string().regex(/^\d{10}$/, 'Ten digits').meta({ example: '1010123456' }),
    taxNumber: z.string().regex(/^3\d{13}3$/, 'Fifteen digits, starting and ending with 3').optional(),
    cityId: z.int().positive().optional(),
  }),
  user: z.object({ fullName: name, phone, email, password, locale }),
})) {}
class SignUpResultDto extends createZodDto(z.object({ companyId: uuid, userId: uuid, status: z.enum(companyStatus.enumValues) })) {}
class LoginDto extends createZodDto(z.object({ login: z.string().min(3).max(200).describe('Phone or email'), password: z.string().min(1).max(200) })) {}
class ChallengeDto extends createZodDto(z.object({ challengeId: uuid, expiresInSeconds: z.int() })) {}
class VerifyDto extends createZodDto(z.object({ challengeId: uuid, code, client: z.enum(['web', 'mobile']).default('mobile').describe('`web` receives the refresh token as a protected cookie instead of in the answer') })) {}
class TokensDto extends createZodDto(z.object({ accessToken: z.string(), expiresInSeconds: z.int(), refreshToken: z.string().nullable().describe('Empty for `web`') })) {}
class RefreshDto extends createZodDto(z.object({ refreshToken: z.string().optional().describe('Leave out in a browser: the cookie is used') })) {}
class ForgotDto extends createZodDto(z.object({ login: z.string().min(3).max(200) })) {}
class ResetDto extends createZodDto(z.object({ challengeId: uuid, code, password })) {}
class LoginAsDto extends createZodDto(z.object({ reason: z.string().trim().min(5).max(300) })) {}
class ProfileDto extends createZodDto(z.object({
  id: uuid, fullName: z.string(), phone: z.string(), email: z.string().nullable(), role: z.enum(userRole.enumValues), locale: z.string(),
  actingAsUser: z.boolean().describe('True when staff are using "Login As"'), permissions: z.array(z.enum(PERMISSIONS)).describe('What this staff user may change'),
  company: z.object({ id: uuid, kind: z.enum(companyKind.enumValues), nameEn: z.string(), nameAr: z.string(), status: z.enum(companyStatus.enumValues), rejectionReason: z.string().nullable() }).nullable(),
})) {}

const COOKIE = 'refresh';
const cookieOptions = { httpOnly: true, sameSite: 'strict' as const, secure: config.APP_ENV === 'production', path: '/v1/auth' };
const readCookie = (req: Request) => req.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

@ApiTags('Login')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Post('sign-up') @Public()
  @Doc({ summary: 'Register a shipper or carrier company', details: 'Creates the company and its first admin. Staff must approve it before it can book or accept.', returns: SignUpResultDto, status: 201, errors: ['validation', 'already_exists'] })
  signUp(@Body() body: SignUpDto) { return this.auth.signUp(body); }

  @Post('login') @Public()
  @Doc({ summary: 'Step 1: phone or email with password', details: 'Sends a 6-digit code. In local mode read the code at `GET /v1/dev/messages`.', returns: ChallengeDto, errors: ['validation', 'wrong_login', 'too_many_tries'] })
  login(@Body() body: LoginDto) { return this.auth.login(body.login, body.password); }

  @Post('verify-code') @Public()
  @Doc({ summary: 'Step 2: the code', details: 'The code works for 2 minutes and 3 tries.', returns: TokensDto, errors: ['validation', 'wrong_code'] })
  async verify(@Body() body: VerifyDto, @Res({ passthrough: true }) res: Response) {
    return this.answer(await this.auth.verifyLogin(body.challengeId, body.code), body.client === 'web', res);
  }

  @Post('refresh') @Public()
  @Doc({ summary: 'Get a new access token', details: 'Each refresh token works once. Using an old one again closes the session.', returns: TokensDto, errors: ['unauthorized'] })
  async refresh(@Body() body: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = body.refreshToken ?? readCookie(req);
    if (!token) throw new AppError('unauthorized');
    return this.answer(await this.auth.refresh(token), !body.refreshToken, res);
  }

  @Post('logout') @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'Sign out this device', returns: OkDto, errors: ['unauthorized'] })
  async logout(@Me() me: Actor, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(me.sessionId);
    if (!me.actingFor) res.clearCookie(COOKIE, cookieOptions); // after "Login As" the cookie still belongs to the staff user
    return { ok: true };
  }

  @Post('forgot-password') @Public()
  @Doc({ summary: 'Ask for a reset code', details: 'The answer is the same whether or not the account exists.', returns: ChallengeDto, errors: ['validation', 'too_many_tries'] })
  forgot(@Body() body: ForgotDto) { return this.auth.forgotPassword(body.login); }

  @Post('reset-password') @Public()
  @Doc({ summary: 'Set a new password with the code', details: 'Signs the user out everywhere.', returns: OkDto, errors: ['validation', 'wrong_code'] })
  async reset(@Body() body: ResetDto) { await this.auth.resetPassword(body.challengeId, body.code, body.password); return { ok: true }; }

  @Get('me') @AllowPending(...userRole.enumValues)
  @Doc({ summary: 'The signed-in user', returns: ProfileDto, errors: ['unauthorized'] })
  me(@Me() me: Actor) { return this.auth.profile(me); }

  @Post('login-as/:id') @Allow(...STAFF) @Needs('login_as')
  @Doc({ summary: 'Open a customer account as staff', details: 'Lasts 1 hour, needs a reason and is written to the activity log.', returns: TokensDto, errors: ['forbidden', 'not_found'] })
  async loginAs(@Me() me: Actor, @Param() { id }: IdParam, @Body() body: LoginAsDto) { return this.auth.loginAs(me, id, body.reason); }

  private answer(tokens: { accessToken: string; expiresInSeconds: number; refreshToken: string }, web: boolean, res: Response) {
    if (!web) return tokens;
    res.cookie(COOKIE, tokens.refreshToken, { ...cookieOptions, maxAge: REFRESH_DAYS * 86_400_000 });
    return { ...tokens, refreshToken: null };
  }
}
