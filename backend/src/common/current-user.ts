import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Role } from './enums';

/** What JwtStrategy.validate() puts on req.user. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/** `@CurrentUser() user: AuthUser` instead of `@Request() req` + req.user. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser =>
    ctx.switchToHttp().getRequest<{ user: AuthUser }>().user,
);
