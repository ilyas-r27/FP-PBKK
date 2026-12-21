import { SetMetadata } from '@nestjs/common';
import { Role } from '../common/enums';

/**
 * Every route needs a valid access token (JwtAuthGuard is global).
 * @Public() opts a route out, e.g. login and register.
 */
export const IS_PUBLIC = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** @Roles('ADMIN') — only these roles may call the route (else 403). */
export const ROLES_KEY = 'roles';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
