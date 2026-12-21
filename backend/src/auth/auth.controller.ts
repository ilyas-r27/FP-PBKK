import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import type { AuthUser } from '../common/current-user';
import { CurrentUser } from '../common/current-user';
import { AuthService } from './auth.service';
import { Public } from './decorators';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

export const REFRESH_COOKIE = 'refresh_token';
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

/**
 * The access token is returned in the body; the frontend keeps it in
 * memory only. The refresh token is put in an HttpOnly cookie that
 * JavaScript cannot read (safe from XSS) and that is only sent to /auth.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private config: ConfigService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(res, await this.auth.register(dto));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(res, await this.auth.login(dto));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.withCookie(res, await this.auth.refresh(this.cookie(req)));
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookie(req));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions());
    return { message: 'Logged out' };
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  private cookie(req: Request): string | undefined {
    return (req.cookies as Record<string, string> | undefined)?.[
      REFRESH_COOKIE
    ];
  }

  private cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      // localhost:3001 and localhost:3000 are the same *site*, so "strict"
      // still works and blocks the cookie on requests from other sites (CSRF).
      sameSite: 'strict',
      secure: this.config.get('NODE_ENV') === 'production',
      path: '/auth',
    };
  }

  /** Moves the refresh token from the body into the cookie. */
  private withCookie(
    res: Response,
    {
      refresh_token,
      ...rest
    }: { refresh_token: string; access_token: string; user: unknown },
  ) {
    res.cookie(REFRESH_COOKIE, refresh_token, {
      ...this.cookieOptions(),
      maxAge: SEVEN_DAYS,
    });
    return rest;
  }
}
