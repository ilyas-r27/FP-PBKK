import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'crypto';
import { Role } from '../common/enums';
import { RulesService } from '../config/rules.service';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const SALT_ROUNDS = 10;

/** The user fields that may leave the server. */
export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    nrpNip: user.nrpNip,
    role: user.role,
  };
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private rules: RulesService,
  ) {}

  async register(dto: RegisterDto) {
    const role = dto.role ?? Role.STUDENT;
    const email = dto.email.toLowerCase();

    // Anyone could claim to be a lecturer; a staff e-mail domain is required.
    const domain = this.rules.lecturerEmailDomain.toLowerCase();
    if (role === Role.LECTURER && !email.endsWith(`@${domain}`)) {
      throw new BadRequestException(
        `Lecturers must register with an @${domain} e-mail address`,
      );
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          name: dto.name,
          nrpNip: dto.nrpNip,
          role,
          passwordHash: await bcrypt.hash(dto.password, SALT_ROUNDS),
        },
      });
      return this.issueTokens(user);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'This e-mail or NRP/NIP is already registered',
        );
      }
      throw error;
    }
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    // The same answer for "unknown e-mail" and "wrong password", so the API
    // does not reveal which e-mail addresses are registered.
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid e-mail or password');
    }
    return this.issueTokens(user);
  }

  /** Checks the refresh token from the cookie and rotates it. */
  async refresh(refreshToken: string | undefined) {
    if (!refreshToken) throw new UnauthorizedException('No refresh token');

    let payload: { sub: string };
    try {
      payload = this.jwt.verify<{ sub: string }>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    // Only the LAST issued refresh token is valid: after a refresh or a
    // logout the stored hash no longer matches an older token.
    if (
      !user?.refreshTokenHash ||
      user.refreshTokenHash !== this.hash(refreshToken)
    ) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    return this.issueTokens(user);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    try {
      const { sub } = this.jwt.verify<{ sub: string }>(refreshToken, {
        secret: this.refreshSecret,
      });
      await this.prisma.user.updateMany({
        where: { id: sub },
        data: { refreshTokenHash: null },
      });
    } catch {
      // an invalid token is already "logged out"
    }
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    return publicUser(user);
  }

  // --- helpers -------------------------------------------------------------

  private get refreshSecret() {
    return this.config.get<string>('JWT_REFRESH_SECRET', 'dev-refresh-secret');
  }

  /**
   * A refresh token is a long random value, so a fast SHA-256 hash is
   * enough to store it (bcrypt is for low-entropy passwords).
   */
  private hash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async issueTokens(user: User) {
    const access_token = this.jwt.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    const refresh_token = this.jwt.sign(
      { sub: user.id, jti: randomUUID() }, // jti: every token is unique
      {
        secret: this.refreshSecret,
        expiresIn: this.config.get<string>(
          'JWT_REFRESH_EXPIRES_IN',
          '7d',
        ) as JwtSignOptions['expiresIn'], // e.g. "7d"
      },
    );
    await this.prisma.user.update({
      where: { id: user.id },
      data: { refreshTokenHash: this.hash(refresh_token) },
    });
    return { access_token, refresh_token, user: publicUser(user) };
  }
}
